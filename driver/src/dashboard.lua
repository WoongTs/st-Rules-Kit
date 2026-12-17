-- On-demand views. Only the last confirmed result of a ready binding is visible.
local assets = require "dashboard_assets"
local layout = require("slot_build").layout
local format_number = require("variables").format_number
local M = {}
local json = "application/json"

-- Fixed response schema. Quote arbitrary UTF-8 text, including control characters.
local special = '[%z\1-\31"\\]'
local function escape(c) return string.format("\\u%04x",string.byte(c)) end
local function quote(s)
  if s:find(special) then s=s:gsub(special,escape) end
  return '"'..s..'"'
end

local function preview(s,n)
  if #s<=n then return s,false end
  local cut=utf8.offset(s,n+1)
  if not cut or cut>#s then return s,false end
  return s:sub(1,cut-1),true
end

local function content(row,full)
  local v=row.value
  if v==nil then return "null" end
  if row.kind=="bool" then return tostring(v) end
  if row.kind=="number" or row.kind=="integer" or row.kind=="boolean" then return format_number(v) end
  if row.kind=="text" then
    if full then return quote(v) end
    local text,cut=preview(v,96)
    return quote(text),cut
  end
  local title,body,cv,cb=v.title,v.body
  if not full then
    title,cv=preview(title,32)
    body,cb=preview(body,64)
  end
  return '{"title":'..quote(title)..',"body":'..quote(body)..'}',cv or cb
end

local function entry(attr,row)
  local value,cut=content(row,false)
  return string.format(
    '"%s":{"key":%s,"revision":%d,"label":%s,"kind":%s,"unit":%s,"status":%s,"updated":%s,"value":%s%s}',
    attr,quote(row.key),row.revision,quote(row.label),quote(row.kind),quote(row.unit),
    quote(row.status),row.updated or "null",value,cut and ',"more":'..row.sequence or "")
end

local function bound(bridge,runtime,key,role,d)
  local state=d and runtime[d.id]
  if state and state.role==role and state.key==key and bridge.binding(d,role) then return state end
end

local function overview(bridge,runtime)
  local children={}
  bridge.visit(function(key,role,label,d,registered)
    local state=bound(bridge,runtime,key,role,d)
    local rows={}
    local status=registered and "missing" or "pending"
    if state then
      for slot,row in pairs(state.slots.snapshot()) do
        rows[#rows+1]=entry(slot,row)
      end
      status=state.lastStatus
    end
    children[#children+1]=string.format(
      '{"id":%s,"key":%s,"role":%s,"label":%s,"status":%s,"rows":{%s}}',
      state and quote(state.webId) or "null",quote(key),quote(role),quote(label),quote(status),table.concat(rows,","))
  end)
  return '{"now":'..os.time()..',"children":['..table.concat(children,",")..']}'
end

function M.release(target,bridge,runtime)
  local id,slot,key,rev=target:match("^(%d+%-%d+) (var%u) ([A-Za-z][A-Za-z0-9_]*) (%d+)$")
  if not layout[slot] or #key>32 or #rev>10 then return "invalid" end
  local result="conflict"
  bridge.visit(function(childKey,role,_,d)
    local state=bound(bridge,runtime,childKey,role,d)
    if state and state.webId==id then
      result=state.release(slot,key,tonumber(rev))
    end
  end)
  return result
end

function M.render(path,bridge,runtime)
  if path=="/" then return assets.html,"text/html",assets end
  if path=="/api/state" then return overview(bridge,runtime),json end
  local id,slot,seq=path:match("^/api/text/(%d+%-%d+)/(var%u)/(%d+)$")
  if not layout[slot] then return end
  -- Recheck binding and sequence. Reading an old URL cannot follow a reassignment.
  local body
  bridge.visit(function(key,role,_,d)
    if role~="text" or not d or not runtime[d.id] or runtime[d.id].webId~=id then return end
    local state=bound(bridge,runtime,key,role,d)
    local row=state and state.slots.snapshot(slot)[slot]
    if row and row.status=="ready" and tostring(row.sequence)==seq then
      body=content(row,true)
    end
  end)
  return body,json
end
return M
