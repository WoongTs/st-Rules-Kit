-- Execute the packaged modules with profile-constrained SDK stand-ins.
local spec = require "slot_build"
local slots = require "slots"
local caps, ids, driver = {}, spec.ids
for role,fields in pairs(schema) do
  caps[ids[role]]={}
  for _,name in ipairs(fields) do
    caps[ids[role]][name]=function(value,options)
      return {name=name,cap=ids[role],value=value,options=options}
    end
  end
end
for command, names in pairs(command_args) do
  assert(table.concat(slots.commands[command],",")==table.concat(names,","))
end
package.preload["st.capabilities"]=function() return caps end
local server,port,failBind=nil,43120,false
local function run(co,...)
  local ok,err=coroutine.resume(co,...)
  assert(ok,err)
end
package.preload.cosock=function() return {spawn=function(task) run(coroutine.create(task)) end} end
package.preload["cosock.socket"]=function() return {tcp=function()
  local s={}
  function s:bind(ip,p)
    assert(p==0)
    if failBind then return nil end
    self.ip=ip
    return true
  end
  function s:listen(n) assert(n<=4); server=self; port=port+1; return true end
  function s:getsockname() return self.ip,port end
  function s:accept() self.co=coroutine.running(); return coroutine.yield() end
  function s:close() self.closed=true end
  return s
end} end
local function fetch(path,method,host,peer,extra,fragment,duplicate)
  assert(server and not server.closed)
  local req=(method or "GET").." "..path.." HTTP/1.1\r\nHost: "..(host or server.ip..":"..port).."\r\n"..(extra or "").."\r\n"
  local client={response="",index=0,reads=0}
  function client:settimeout(n) assert(n<=2); self.timeout=n end
  function client:getstats() return self.index end
  function client:getpeername() return peer or "192.168.0.54" end
  function client:receive(n)
    assert(n>=1 and n<=1023)
    self.reads=self.reads+1
    local take=self.timeout==0 and math.min(n,(fragment or 1024)-1) or 1
    local data=req:sub(self.index+1,self.index+take)
    self.index=self.index+#data
    if #data<n then return nil,"timeout",duplicate and data..data or data end
    return data
  end
  function client:send(value) self.response=self.response..value; return #value end
  function client:close() self.closed=true end
  run(server.co,client)
  assert(client.closed)
  return client.response,client.reads
end
local function overview() return fetch("/api/state") end
local function release(target,origin,extra)
  local headers="Origin: "..(origin or "http://"..server.ip..":"..port).."\r\nContent-Length: 0\r\n"
  if target then headers=headers.."X-Rules-Kit-Release: "..target.."\r\n" end
  return fetch("/api/release","POST",nil,nil,headers..(extra or ""),11)
end
package.preload.log=function() return {warn=function(s) error(s) end} end
package.preload["st.driver"]=function()
  return function(_,opts)
    driver={opts=opts,timers={},requests={}}
    function driver:run() end
    function driver:get_devices() return {} end
    function driver:try_create_device(req) self.requests[#self.requests+1]=req end
    function driver:call_with_delay(s,f) self.timers[#self.timers+1]={s=s,f=f} end
    function driver:sync()
      local due=self.timers
      self.timers={}
      for _,t in ipairs(due) do t.f() end
    end
    return driver
  end
end
local function mock(req)
  local d={id=req.parent_assigned_child_key or "parent",device_network_id=req.device_network_id,
    label=req.label,fields={},children={},events={},components={},profile={components={}}}
  for _,c in ipairs(profiles[req.profile]) do
    d.profile.components[c.id]=c
    d.components[c.id]={}
    for _,cap in ipairs(c.capabilities) do d.components[c.id][cap.id]={} end
  end
  function d:online() end
  function d:supports_capability_by_id(id) return self.components.main[id] ~= nil end
  function d:get_child_by_parent_assigned_key(key) return self.children[key] end
  function d:get_field(k) return self.fields[k] end
  function d:get_latest_state(component,cap,attr)
    self.reads=(self.reads or 0)+1
    local value=self.components[component][cap][attr]
    if type(value)=="table" then return value.value,value end
    return value,{value=value}
  end
  function d:set_field(k,v,opt) assert(opt.persist); self.fields[k]=v end
  function d:emit_component_event(c,e)
    assert(self.components[c.id][e.cap], "wrong capability or component")
    assert(e.name~="variables","retired parent variable summary")
    if e.name=="bindings" then
      for _,entry in pairs(e.value.value) do
        assert(entry.state and entry.label and entry.kind and entry.unit)
        for k in pairs(entry) do
          assert(k=="state" or k=="label" or k=="kind" or k=="unit","unexpected binding field: "..k)
        end
      end
    end
    self.components[c.id][e.cap][e.name]=e.value
    self.events[#self.events+1]=e
  end
  function d:emit_event(e) return self:emit_component_event(self.profile.components.main,e) end
  return d
end
do
  boot()
  local opts=driver.opts
  local h=opts.capability_handlers
  opts.discovery(driver,nil,function() return true end)
  local function check_device(index,label,model)
    local request=driver.requests[index]
    assert(request.label==label and request.manufacturer=="Rules Kit" and request.model==model)
  end
  check_device(1,"Rules Kit","Manager")
  local parent=mock(driver.requests[1])
  opts.lifecycle_handlers.init(driver,parent)
  local addr=parent.components.main[ids.address]
  assert(addr.url=="연결 대기" and not server)
  driver.environment_info={hub_ipv4="192.168.0.12"}
  opts.lan_info_changed_handler(driver,driver.environment_info.hub_ipv4)
  assert(addr.url=="http://192.168.0.12:43121")
  local page,reads=fetch("/")
  assert(page:find("connect-src 'self' https://api.smartthings.com;",1,true))
  assert(fetch("/api/release"):find("405 Method"))
  assert(fetch("/api/release","POST"):find("403 Forbidden"))
  assert(release(nil):find("403 Forbidden"))
  assert(not h[ids.address] and not h[ids.overview] and page:find("변수 현황판") and page:find("script%-src 'sha256%-"))
  assert(reads==2 and page:find("Cache%-Control: private, no%-cache"))
  local etag=assert(page:match('ETag: ("[^"]+")'))
  local cached=fetch("/",nil,nil,nil,"If-None-Match: "..etag.."\r\n")
  assert(cached:find("304 Not Modified") and cached:find("\r\n\r\n$"))
  assert(fetch("/",nil,nil,nil,'If-None-Match: "old"\r\n'):find("200 OK"))
  local empty=fetch("/api/state",nil,nil,nil,"If-None-Match: "..etag.."\r\n")
  assert(empty:find("200 OK") and empty:find('"children":[]',1,true) and empty:find("application/json"))
  assert(empty:find("Cache%-Control: no%-store") and not empty:find("ETag:"))
  assert(fetch("/api/state","HEAD"):find("\r\n\r\n$"))
  assert(fetch("/api/state","PUT"):find("405 Method"))
  for _,fragment in ipairs({1,3,19,137,1024}) do
    local response=fetch("/",nil,nil,nil,"X-Test: "..string.rep("a",2048).."\r\n",fragment,true)
    assert(response==page)
  end
  assert(fetch("/",nil,nil,nil,string.rep("X-Test: "..string.rep("a",3000).."\r\n",3))=="")
  assert(fetch("/",nil,nil,nil,string.rep("X-Test: x\r\n",50)):find("431 Request"))
  assert(fetch("/","HEAD"):find("\r\n\r\n$"))
  assert(fetch("/","POST"):find("405 Method"))
  assert(fetch("/?child=1"):find("404 Not Found"))
  assert(fetch("/","GET","example.test"):find("400 Bad"))
  assert(fetch("/",nil,nil,"203.0.113.7")=="")
  assert(fetch("/",nil,nil,nil,"Sec-Fetch-Site: cross-site\r\n"):find("403 Forbidden"))
  assert(fetch("/",nil,nil,nil,"Host: example.test\r\n"):find("400 Bad"))
  assert(fetch("/",nil,nil,nil,string.rep("x",4200))=="")
  assert(not h[ids.guide])
  local function check_guide(device,role)
    for field,value in pairs(expected_guide[role]) do
      assert(device.components.main[ids[role]][field]==value,field)
      local count=0
      for _,event in ipairs(device.events) do
        if event.name==field then
          assert(event.cap==ids[role] and event.options.visibility.displayed==false,field)
          count=count+1
        end
      end
      assert(count==1,field)
    end
  end
  check_guide(parent,"guide")
  local function send(d,role,cmd,...)
    driver.opts.capability_handlers[ids[role]][cmd](driver,d,{component="main",positional_args={...}})
  end
  send(parent,"bridge","addCalculator")
  send(parent,"bridge","addText")
  send(parent,"bridge","createChild","calculator1","calculator","RK Calc 1","-")
  assert(#driver.requests==3)
  check_device(2,"RK Calc 1","Calc")
  check_device(3,"RK Text 1","Text")
  assert(overview():find('"status":"pending"'))
  local c,t=mock(driver.requests[2]),mock(driver.requests[3])
  parent.children[c.id],parent.children[t.id]=c,t
  opts.lifecycle_handlers.init(driver,c)
  opts.lifecycle_handlers.init(driver,t)
  driver:sync()
  check_guide(c,"calculator")
  check_guide(t,"text")
  local parentInfo=parent.components.main[ids.bridge]
  assert(parentInfo.children=="RK Calc 1\nRK Text 1" and parentInfo.variables==nil)
  local card=parent.components.main[ids.overview]
  assert(card.summary=="Calc 1 · Text 1")
  local start=#parent.events
  send(parent,"bridge","refreshChildren")
  for i=start+1,#parent.events do assert(parent.events[i].cap~=ids.overview) end
  assert(c.components.main[ids.calculator].protocolVersion=="1.1")
  local info=c.components.main[ids.calculator]
  assert(info.usage=="0 / 20" and next(info.bindings.value)==nil)
  send(c,"calculator","formula","varC","reading","x","측정값","W",{x=38})
  assert(info.usage=="1 / 20" and c.components.main[ids.number].varC==38)
  assert(info.bindings.value.varC.state=="reading")
  send(c,"calculator","compute","varA","rooms","mean","평균","C",{a=24,b=26})
  local calc,txt=c.components.main,t.components.main
  local n=calc[ids.number].varA
  assert(n==25 and calc[ids.calculator].bindings.value.varA.unit=="C" and calc[ids.calculator].usage=="2 / 20")
  send(t,"text","renderText","varA","summary","none","집 안","평균 {{n:1}}도",{n=n})
  assert(txt[ids.content].varA=="평균 25.0도")
  local before=#parent.events+#c.events+#t.events
  local data=overview()
  assert(data:find("평균 25.0도",1,true),data:sub(1,160))
  assert(data:find('"value":38') and data:find('"unit":"W"'))
  assert(data:find('"varC":') and not data:find('"varB":') and not data:find("var01"))
  assert(fetch("/")==page and not page:find("평균 25.0도",1,true))
  assert(before==#parent.events+#c.events+#t.events)
  assert(not data:find("{{n:1}}",1,true))
  for _=1,25 do
    local response=overview()
    local body=response:match("\r\n\r\n(.*)$")
    assert(response:find("Cache%-Control: no%-store") and tonumber(response:match("Content%-Length: (%d+)"))==#body)
  end
  assert(before==#parent.events+#c.events+#t.events)
  local function bath(v)
    send(c,"calculator","compute","varB","fan","subtract","습도 차","%p",{left=v,right=50})
  end
  for index,value in ipairs({56,55,55,44}) do
    bath(value)
    assert(calc[ids.number].varB==value-50 and calc[ids.sequence].varB==index)
  end
  assert(calc[ids.sequence].varA==1 and calc[ids.number].varA==25)
  assert(txt[ids.sequence].varA==1 and not txt[ids.sequence].varB)
  -- A second calculator can reuse the same slot and key without sharing data.
  local clock=os.time
  local now=clock()+4
  os.time=function() return now end
  send(parent,"bridge","addCalculator")
  send(parent,"bridge","addCalculator")
  assert(#driver.requests==4 and driver.requests[4].parent_assigned_child_key=="calculator2")
  check_device(4,"RK Calc 2","Calc")
  local second=mock(driver.requests[4])
  parent.children[second.id]=second
  opts.lifecycle_handlers.init(driver,second)
  driver:sync()
  assert(parentInfo.summary=="문구 1대 · 계산기 2대" and parentInfo.children=="RK Calc 1\nRK Calc 2\nRK Text 1")
  assert(card.summary=="Calc 2 · Text 1")
  send(second,"calculator","compute","varA","rooms","add","합계","W",{left=40,right=2})
  assert(second.components.main[ids.number].varA==42 and second.components.main[ids.sequence].varA==1)
  assert(calc[ids.number].varA==25 and calc[ids.sequence].varA==1 and calc[ids.calculator].status=="ready")
  assert(overview():find('"label":"RK Calc 2"',1,true))
  now=now+4
  send(parent,"bridge","addCalculator")
  check_device(5,"RK Calc 3","Calc")
  os.time=clock
  local third=mock(driver.requests[5])
  parent.children[third.id]=third
  opts.lifecycle_handlers.init(driver,third)
  driver:sync()
  for _,extra in ipairs({second,third}) do
    parent.children[extra.id]=nil
    opts.lifecycle_handlers.removed(driver,extra)
  end
  assert(parentInfo.summary=="문구 1대 · 계산기 1대" and calc[ids.number].varA==25)
  assert(card.summary=="Calc 1 · Text 1")
  for i=3,20 do
    local slot="var"..string.char(64+i)
    local attr=slot
    if i==3 then
      send(c,"calculator","formula",slot,"reading","x","측정값","W",{x=i+9})
    else
      send(c,"calculator","compute",slot,"c"..i,"add","계산 "..i,"W",{left=i,right=9})
    end
    send(t,"text","renderText",slot,"t"..i,"none","문구 "..i,"값 {{v}}",{v=i})
    assert(calc[ids.number][attr]==i+9 and calc[ids.sequence][attr]==(i==3 and 2 or 1))
    assert(txt[ids.content][attr]=="값 "..i and txt[ids.sequence][attr]==1)
  end
  for i=1,2 do
    send(t,"text","renderMessage","varB","notice","add","합계","합계","{{result:0}}W",{left=9,right=0})
    local msg=txt[ids.notice].varB.value
    assert(msg.title=="합계" and msg.body=="9W" and txt[ids.sequence].varB==i)
    assert(t.events[#t.events].cap==ids.sequence)
  end
  assert(calc[ids.calculator].usage=="20 / 20" and txt[ids.text].usage=="20 / 20")
  assert(overview():find('"value":{"title":"합계","body":"9W"}',1,true))
  send(c,"calculator","compute","varA","another","add","다른 값","W",{left=2,right=3})
  assert(calc[ids.calculator].status:find("conflict") and calc[ids.number].varA==25)
  assert(calc[ids.calculator].status=="varA · conflict")
  assert(overview():find("varA · conflict") and not overview():find("var01"))
  send(c,"calculator","releaseSlot","varA","rooms")
  assert(not calc[ids.calculator].bindings.value.varA)
  send(c,"calculator","compute","var01","bad","subtract","test","%p",{left=2,right=3})
  assert(calc[ids.calculator].status=="bad_arguments" and not calc[ids.calculator].bindings.value.varA)
  send(c,"calculator","compute","varA","newRooms","mean","평균","C",{a=24,b=26})
  assert(calc[ids.sequence].varA==2)
  send(c,"calculator","compute","temp01","bad","subtract","test","%p",{left=2,right=3})
  assert(calc[ids.calculator].status=="bad_arguments" and not h[ids.calculator].ack)
  assert(not h[ids.calculator].setVisible and not h[ids.text].setVisible)
  send(c,"calculator","formula","varA","newRooms","a + b","평균","C",{a=10,b=15})
  assert(calc[ids.calculator].status=="ready" and txt[ids.text].status=="ready")
  assert(calc[ids.sequence].varA==3 and calc[ids.calculator].bindings.value.varA.state=="newRooms")
  assert(overview():find("습도 차") and not overview():find('"visible":'))
  local calcId=assert(overview():match('"id":"(%d+%-%d+)","key":"[^"]+","role":"calculator"'))
  local target=calcId.." varB fan 4"
  assert(overview():find('"key":"fan","revision":4',1,true))
  assert(release(target,"http://wrong.invalid"):find("403 Forbidden"))
  assert(release(target,nil,"Sec-Fetch-Site: same-site\r\n"):find("403 Forbidden"))
  assert(release(target,nil,"X-Rules-Kit-Release: duplicate\r\n"):find("400 Bad"))
  assert(release(target,nil,"Content-Length: 3\r\n"):find("400 Bad"))
  assert(release(target,nil,"Transfer-Encoding: chunked\r\n"):find("400 Bad"))
  assert(release(target.." extra"):find("400 Bad"))
  assert(release(calcId.." varZ fan 4"):find("400 Bad"))
  assert(release("0-0 varB fan 4"):find("409 Conflict"))
  assert(release(calcId.." varB wrong 4"):find("409 Conflict"))
  assert(release(calcId.." varB fan 3"):find("409 Conflict"))
  assert(calc[ids.calculator].bindings.value.varB.state=="fan")
  assert(release(target,nil,"Sec-Fetch-Site: same-origin\r\n"):find('{"released":true}',1,true))
  assert(release(target):find("409 Conflict"))
  assert(calc[ids.calculator].usage=="19 / 20" and calc[ids.sequence].varB==4)
  assert(not calc[ids.calculator].bindings.value.varB)
  assert(not overview():find("습도 차"))
  send(c,"calculator","formula","varB","reviewBool","bool(x > 0)","Flag","-",{x=0})
  assert(release(target):find("409 Conflict"))
  assert(calc[ids.bool].varB==false and overview():find('"value":false',1,true))
  send(c,"calculator","releaseSlot","varB","reviewBool")
  send(c,"calculator","formula","varB","reviewInt","int(x)","Level","-",{x=64.5})
  assert(calc[ids.integer].varB==65 and overview():find('"value":65',1,true))
  send(c,"calculator","releaseSlot","varB","reviewInt")
  send(parent,"bridge","refreshChildren")
  opts.lifecycle_handlers.infoChanged(driver,t)
  driver:sync()
  check_guide(parent,"guide")
  check_guide(c,"calculator")
  check_guide(t,"text")
  local original=server
  opts.lan_info_changed_handler(driver,original.ip)
  assert(server==original)
  driver.environment_info.hub_ipv4="192.168.0.21"
  failBind=true
  opts.lan_info_changed_handler(driver,driver.environment_info.hub_ipv4)
  assert(original.closed and addr.url=="연결 확인 필요")
  failBind=false
  driver.timers[#driver.timers].f()
  assert(addr.url=="http://192.168.0.21:43122")
  send(c,"calculator","formula","varB","zero","x","<온도 & 습도>","℃",{x=0})
  assert(overview():find("<온도 & 습도>",1,true) and overview():find('"value":0'))
  local function long(text)
    send(t,"text","renderText","varT","t20","none","문구 20","값 {{v}}",{v=text})
    return overview()
  end
  local sample=long(string.rep("한",93).."🙂"..'숨긴 꼬리"\\'.."\n")
  assert(sample:find("🙂…")==nil and sample:find("🙂",1,true) and not sample:find("숨긴 꼬리"))
  assert(sample:find('"more":2'))
  local child=assert(sample:match('"id":"(%d+%-%d+)","key":"[^"]+","role":"text"'))
  local detail="/api/text/"..child.."/varT/"
  local events=#t.events
  local full=fetch(detail.."2")
  assert(full:find("Cache%-Control: no%-store") and full:find([[숨긴 꼬리\u0022\u005c\u000a]],1,true))
  assert(#t.events==events and txt[ids.sequence].varT==2)
  assert(fetch(detail.."2","POST"):find("405 Method"))
  assert(fetch("/api/text/0-0/varT/2"):find("404 Not Found"))
  assert(fetch("/api/text/"..child.."/var01/2"):find("404 Not Found"))
  assert(not long("새 값"):find('"more":'))
  assert(fetch(detail.."2"):find("404 Not Found"))
  assert(release(child.." varT t20 2"):find("409 Conflict"))
  assert(release(child.." varT t20 3"):find("200 OK"))
  assert(fetch(detail.."3"):find("404 Not Found"))
  send(t,"text","renderMessage","varT","next","none","새 안내",string.rep("가",33),string.rep("나",65),{})
  assert(overview():find('"more":4') and not overview():find(string.rep("나",65)))
  assert(fetch(detail.."4"):find(string.rep("가",33)) and fetch(detail.."4"):find(string.rep("나",65)))
  assert(fetch(detail.."2"):find("404 Not Found"))
  local oldChild=parent.children[t.id]
  parent.children[t.id]=nil
  send(parent,"bridge","refreshChildren")
  assert(fetch(detail.."4"):find("404 Not Found"))
  assert(overview():find('"status":"missing"') and not overview():find("평균 25.0도",1,true))
  parent.children[t.id]=oldChild
  send(parent,"bridge","refreshChildren")
  local function checkSilent(d,start)
    for i=start+1,#d.events do
      assert(not d.events[i].name:match("^var[A-T]$"),"replayed slot event on boot")
    end
  end
  local firstC,firstT=#c.events,#t.events
  local originalTime=t.fields["strc.fixed.varT"].last.updated
  opts.lifecycle_handlers.removed(driver,parent)
  assert(server.closed)
  boot()
  driver.environment_info={hub_ipv4="192.168.0.21"}
  driver.opts.lifecycle_handlers.init(driver,parent)
  driver:sync()
  local cold=overview()
  assert(not cold:find('"status":"stale"') and cold:find("평균 25.0도",1,true))
  assert(cold:find('"value":0',1,true) and cold:find('"value":{"title":"합계","body":"9W"}',1,true))
  assert(t.fields["strc.fixed.varT"].last.updated==originalTime and txt[ids.sequence].varT==4)
  assert(not c.reads and not t.reads)
  for slot in pairs(spec.layout) do
    assert(calc[ids.calculator].bindings.value[slot].state==c.fields["strc.fixed."..slot].key)
    assert(txt[ids.text].bindings.value[slot].state==t.fields["strc.fixed."..slot].key)
  end
  local textId=assert(cold:match('"id":"(%d+%-%d+)","key":"[^"]+","role":"text"'))
  assert(fetch("/api/text/"..textId.."/varT/4"):find(string.rep("나",65)))
  checkSilent(c,firstC)
  checkSilent(t,firstT)
  assert(addr.url=="http://192.168.0.21:43123")
  send(t,"text","renderText","varF","t6","none","습도",
    "평균 {{mean(a,b,c):0}}%, 최고 {{max(a,b,c):0}}%",{a=45,b=55,c=65})
  assert(txt[ids.content].varF=="평균 55%, 최고 65%",txt[ids.text].status)
  assert(txt[ids.sequence].varF==2)
  assert(t.events[#t.events].cap==ids.sequence)
  driver.opts.lifecycle_handlers.removed(driver,parent)
  assert(server.closed)
end
-- Upgrade an installed 1.1 child without a stored result or timestamp.
do
  boot()
  driver.environment_info={hub_ipv4="192.168.0.12"}
  local p=mock({profile="strc-slot-bridge",device_network_id=spec.networkId})
  local child=mock({profile="strc-calculator",parent_assigned_child_key="calculator1",label="RK Calc 1"})
  p.children.calculator1=child
  p.fields["strc.registry.v1_1"]={calculator1={id=child.id,kind="calculator",label=child.label,unit="-"}}
  local main=child.components.main
  local previous={}
  main[ids.calculator].bindings={value=previous}
  for _,slot in ipairs({"varA","varB","varC","varD","varE","varF","varG","varH","varI"}) do
    local kind=slot=="varE" and "bool" or "integer"
    child.fields["strc.fixed."..slot]={label=slot,kind=kind,unit="-",visible=true,sequence=7,
      key="key"..slot,definition="formulaInteger;1:x;1:-;x"}
    previous[slot]={kind=kind,key="key"..slot,status="ready"}
    main[ids.sequence][slot]=7
    main[ids.integer][slot]=65
  end
  previous.varA.key="different"
  previous.varB.status="divide_by_zero"
  main[ids.sequence].varD=6
  main[ids.bool].varE=false
  main[ids.integer].varF=nil
  previous.varG={kind="integer",state="keyvarG"}
  previous.varH={kind="integer",state="different"}
  previous.varI={kind="integer",state="!stale"}
  driver.opts.lifecycle_handlers.init(driver,p)
  driver:sync()
  local bindings=main[ids.calculator].bindings.value
  assert(bindings.varA.state=="!stale" and bindings.varB.state=="!divide_by_zero")
  assert(main[ids.calculator].status=="varB · divide_by_zero")
  assert(bindings.varC.state=="keyvarC" and bindings.varD.state=="!uncertain")
  assert(bindings.varE.state=="keyvarE" and bindings.varF.state=="!stale")
  assert(bindings.varG.state=="keyvarG" and bindings.varH.state=="!stale" and bindings.varI.state=="!stale")
  assert(child.fields["strc.fixed.varC"].last.value==65 and child.fields["strc.fixed.varE"].last.value==false)
  assert(child.fields["strc.fixed.varC"].definition==nil and child.fields["strc.fixed.varC"].visible==nil)
  assert(overview():find('"key":"keyvarB"',1,true) and overview():find('"status":"divide_by_zero"',1,true))
  assert(overview():find('"updated":null,"value":65',1,true))
  for _,event in ipairs(child.events) do assert(not event.name:match("^var[A-T]$")) end
  local function write(slot,value)
    driver.opts.capability_handlers[ids.calculator].formula(driver,child,{component="main",
      positional_args={slot,"key"..slot,"int(x)",slot,"-",{x=value}}})
  end
  write("varC",10)
  assert(main[ids.sequence].varC==8 and main[ids.integer].varC==10)
  assert(main[ids.calculator].status=="varB · divide_by_zero")
  write("varB",0)
  assert(main[ids.calculator].status=="varD · uncertain")
  assert(main[ids.calculator].bindings.value.varB.state=="keyvarB")
  write("varD",5)
  assert(main[ids.calculator].status=="ready")
  write("varC","invalid")
  assert(main[ids.calculator].bindings.value.varC.state=="!not_number")
  assert(main[ids.sequence].varC==8 and main[ids.integer].varC==10)
  assert(overview():find('"key":"keyvarC"',1,true) and overview():find('"status":"not_number"',1,true))
  write("varC",0)
  assert(main[ids.calculator].bindings.value.varC.state=="keyvarC" and main[ids.sequence].varC==9)
  driver.opts.lifecycle_handlers.removed(driver,p)
end
-- A 1.0 upgrade keeps the existing LAN device and the two assigned children.
do
  -- Simulate a hub that has not yet refreshed the SDK's child attributes.
  caps[ids.calculator].displayStatus=nil
  caps[ids.text].displayStatus=nil
  boot()
  local handlers=driver.opts.lifecycle_handlers
  local function old(key)
    local d=mock({profile="strc-slot-bridge",parent_assigned_child_key=key,
      device_network_id=not key and spec.networkId or nil})
    d.components.main={}
    function d:try_update_metadata(next)
      assert(not self.pending)
      self.pending=next.profile
    end
    function d:changed()
      local updated=mock({profile=assert(self.pending)})
      self.components,self.profile,self.pending=updated.components,updated.profile,nil
      handlers.infoChanged(driver,self)
    end
    return d
  end
  local p,c,t=old(),old("state1"),old("text1")
  c.label,t.label="STRC 상태 1","STRC 문구 1"
  p.children={state1=c,text1=t}
  p.fields["strc.registry.v1"]={
    state1={kind="state",id=c.id,label="STRC 상태 1",unit="C"},
    text1={kind="text",id=t.id,label="STRC 문구 1",unit="-"}}
  driver.environment_info={hub_ipv4="192.168.0.12"}
  handlers.init(driver,t); handlers.init(driver,p); handlers.init(driver,c)
  assert(p.pending=="strc-slot-bridge" and not c.pending)
  p:changed(); driver:sync()
  assert(c.pending=="strc-calculator" and t.pending=="strc-composer")
  t:changed(); c:changed(); driver:sync()
  assert(c.components.main[ids.calculator].variableKey=="state1")
  assert(t.components.main[ids.text].variableKey=="text1")
  for _,pair in ipairs({{c,ids.calculator},{t,ids.text}}) do
    local info=pair[1].components.main[pair[2]]
    assert(info.status=="ready" and info.displayStatus==nil)
  end
  assert(p.components.main[ids.bridge].summary=="문구 1대 · 계산기 1대")
  assert(p.components.main[ids.bridge].children=="RK Calc 1\nRK Text 1")
  assert(overview():find("RK Calc 1",1,true) and overview():find("RK Text 1",1,true))
  t.label="저녁 안내"
  assert(overview():find("저녁 안내",1,true) and not overview():find("RK Text 1",1,true))
  assert(c.components.main[ids.calculator].usage=="0 / 20" and not c.components.main[ids.sequence].varA)
  assert(#driver.requests==0 and p.fields["strc.registry.v1"].state1.kind=="state")
  driver.opts.capability_handlers[ids.bridge].addText(driver,p,{component="main"})
  assert(driver.requests[1].label=="RK Text 2" and driver.requests[1].parent_assigned_child_key=="text2")
  driver.opts.capability_handlers[ids.bridge].addCalculator(driver,p,{component="main"})
  assert(driver.requests[2].label=="RK Calc 2" and driver.requests[2].parent_assigned_child_key=="calculator2")
  handlers.removed(driver,p)
end
print("PASS: offline boot, main only, all 20 variables per child, repeat, release and isolation")
