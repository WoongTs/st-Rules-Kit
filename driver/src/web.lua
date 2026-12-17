-- LAN dashboard. Only a single local release operation accepts POST.
local cosock = require "cosock"
local socket = require "cosock.socket"
local M = {}

local function private(ip)
  if type(ip) ~= "string" then return false end
  local a,b,c,d = ip:match("^(%d+)%.(%d+)%.(%d+)%.(%d+)$")
  if not a or tonumber(b)>255 or tonumber(c)>255 or tonumber(d)>255 then return false end
  return a=="10" or a=="192" and b=="168" or a=="172" and tonumber(b)>=16 and tonumber(b)<=31
end

local function reply(client, code, body, mime, head, page, allow)
  body = body or ""
  local cache="Cache-Control: no-store\r\n"
  local policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  if page then
    cache="Cache-Control: private, no-cache\r\nETag: "..page.etag.."\r\n"
    policy=policy.."; connect-src 'self' https://api.smartthings.com; img-src data:; script-src 'sha256-"..page.script.."'; style-src 'sha256-"..page.style.."'"
  end
  local headers = "HTTP/1.1 "..code.."\r\nContent-Type: "..(mime or "text/plain").."; charset=utf-8\r\n" ..
    "Content-Security-Policy: "..policy.."\r\n"..cache..
    "Referrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n" ..
    "Cross-Origin-Resource-Policy: same-origin\r\nConnection: close\r\n" ..
    (code=="405 Method Not Allowed" and "Allow: "..(allow or "GET, HEAD").."\r\n" or "") ..
    "Content-Length: "..#body.."\r\n\r\n"
  if client:send(headers) and not head and #body>0 then client:send(body) end
end

-- Wait for the start of each fragment, then drain buffered data without waiting
-- for a full block. A line read with '*l' would have no bound before the newline.
local function reader(client)
  local deadline,total=os.time()+3,0
  local buffer,pos="",1
  return function()
    while true do
      local nl=buffer:find("\n",pos,true)
      if nl then
        if nl-pos>=4096 then return end
        local start=pos
        pos=nl+1
        return (buffer:sub(start,nl-1):gsub("\r$",""))
      end
      if #buffer-pos+1>=4096 or total>=8192 or os.time()>=deadline then return end
      local first=client:receive(1)
      if not first then return end
      total=total+1
      local rest=""
      if total<8192 then
        client:settimeout(0)
        local data,_,partial=client:receive(math.min(1023,8192-total))
        client:settimeout(2)
        rest=data or partial or ""
        -- Some cosock versions append the last partial again on timeout.
        if not data and #rest>0 and client.getstats then
          local received=client:getstats()
          if received and received>=total then rest=rest:sub(1,received-total) end
        end
        total=total+#rest
      end
      if total>8192 or os.time()>deadline then return end
      buffer=buffer:sub(pos)..first..rest
      pos=1
    end
  end
end

local function request(client, address, render, release)
  if not private(client:getpeername()) then return end
  client:settimeout(2)
  local line=reader(client)
  local first=line()
  if not first then return end
  local method,path=first:match("^(%u+) (%S+) HTTP/1%.[01]$")
  if not method then return reply(client,"400 Bad Request") end
  local host,etag,origin,target,length,site
  for _=1,48 do
    local h=line()
    if not h then return end
    if h=="" then
      if host~=address then return reply(client,"400 Bad Request") end
      if path=="/api/release" then
        if method~="POST" then return reply(client,"405 Method Not Allowed",nil,nil,nil,nil,"POST") end
        -- The header is not an authentication secret. It prevents cross-origin form submits.
        if origin~="http://"..address or (site and site~="same-origin") or not target then
          return reply(client,"403 Forbidden")
        end
        if length~="0" or #target>100 then return reply(client,"400 Bad Request") end
        local ok,result=pcall(release,target)
        if not ok or not result then return reply(client,"503 Service Unavailable") end
        if result=="invalid" then return reply(client,"400 Bad Request") end
        if result=="conflict" or result=="busy" then return reply(client,"409 Conflict") end
        if result~="released" then return reply(client,"503 Service Unavailable") end
        return reply(client,"200 OK",'{"released":true}',"application/json")
      end
      if method~="GET" and method~="HEAD" then return reply(client,"405 Method Not Allowed") end
      local ok,body,mime,page=pcall(render,path)
      if not ok then return reply(client,"503 Service Unavailable") end
      if not body then return reply(client,"404 Not Found") end
      if page and etag==page.etag then return reply(client,"304 Not Modified",body,mime,true,page) end
      return reply(client,"200 OK",body,mime,method=="HEAD",page)
    end
    local name,value=h:match("^([%w%-]+):%s*(.-)%s*$")
    if not name then return reply(client,"400 Bad Request") end
    name=name:lower()
    if name=="host" then
      if host then return reply(client,"400 Bad Request") end
      host=value
    elseif name=="origin" then
      if origin then return reply(client,"400 Bad Request") end
      origin=value
    elseif name=="x-rules-kit-release" then
      if target then return reply(client,"400 Bad Request") end
      target=value
    elseif name=="content-length" then
      if length then return reply(client,"400 Bad Request") end
      length=value
    elseif name=="transfer-encoding" then
      return reply(client,"400 Bad Request")
    elseif name=="if-none-match" then
      etag=value
    elseif name=="sec-fetch-site" then
      if site or value=="cross-site" then return reply(client,"403 Forbidden") end
      site=value
    end
  end
  return reply(client,"431 Request Header Fields Too Large")
end

function M.new(driver, emit, render, release)
  local self, listener, bound, desired = {}
  local clients, closed, retry = {}, false, nil
  local last
  local function publish(value)
    if value==last then return true end
    if emit(value)==false then return false end
    last=value
    return true
  end
  local function stop()
    local old=listener
    listener,bound=nil,nil
    if old then pcall(old.close,old) end
    for c in pairs(clients) do
      clients[c]=nil
      pcall(c.close,c)
    end
  end
  local function later()
    if retry or closed then return end
    retry=true
    driver:call_with_delay(10,function()
      retry=nil
      if not closed and not listener then
        self.update(desired or (driver.environment_info or {}).hub_ipv4)
      end
    end)
  end
  local function accept(server,address)
    while listener==server do
      local ok,client=pcall(server.accept,server)
      if listener~=server then
        if ok and client then pcall(client.close,client) end
        return
      end
      if not ok or not client then
        stop()
        publish("연결 대기")
        later()
        return
      end
      local n=0
      for _ in pairs(clients) do n=n+1 end
      if n>=4 then
        client:close()
      else
        clients[client]=true
        cosock.spawn(function()
          if clients[client] then pcall(request,client,address,render,release) end
          clients[client]=nil
          pcall(client.close,client)
        end,"STRC page")
      end
    end
  end
  function self.update(ip)
    if closed or listener and bound==ip then return end
    local changed=desired~=ip
    stop()
    desired=ip
    if not last or changed then publish("연결 대기") end
    if not private(ip) then desired=nil; later(); return end
    local ok=pcall(function()
      local srv=assert(socket.tcp())
      listener=srv
      assert(srv:bind(ip,0))
      assert(srv:listen(4))
      local _,port=srv:getsockname()
      assert(tonumber(port) and tonumber(port)>0)
      local address=ip..":"..port
      bound=ip
      cosock.spawn(function() accept(srv,address) end,"STRC LAN")
      assert(publish("http://"..address)~=false)
    end)
    if not ok then
      stop()
      publish("연결 확인 필요")
      later()
    end
  end
  function self.close()
    closed=true
    stop()
  end
  return self
end

return M
