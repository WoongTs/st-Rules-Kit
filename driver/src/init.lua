-- Rules Kit 1.1. Keep the LAN parent and registered child identities.
local Driver = require "st.driver"
local capabilities = require "st.capabilities"
local log = require "log"
local Bridge = require "bridge"
local Slots = require "slots"
local Web = require "web"
local Dashboard = require "dashboard"
local spec = require "slot_build"
local caps, layout = spec.ids, spec.layout
local network = spec.networkId
local brand = "Rules Kit"
local parent, bridge, last_scan, web
local runtime, queues = {}, {}
local registry = "strc.registry.v1_1"
local profiles = {calculator="strc-calculator",text="strc-composer"}
local updating = {}
local webSession, webId = tostring(os.time()), 0
local persist = {persist=true}
local function emit(device, role, name, value, hidden)
  local ok = pcall(function()
    if type(value) == "table" then value = {value=value} end
    local options
    if hidden or role == "sequence" or name == "bindings" then options = {visibility={displayed=false}} end
    local event = assert(capabilities[caps[role]][name](value, options))
    assert(device:emit_event(event) ~= false)
  end)
  if not ok then log.warn("Rules Kit slot event failed: " .. name) end
  return ok
end
local function publish_guide(device,role)
  for _,pair in ipairs(require("ai_" .. role)) do
    emit(device,role,pair[1],pair[2],true)
  end
end
local function supported(d,role)
  return caps[role] and d:supports_capability_by_id(caps[role])
end
local function summary(state)
  local count,bindings = state.slots.summary()
  local usage = tostring(count) .. " / " .. spec.varCount
  if state.usage~=usage and emit(state.device,state.role,"usage",usage) then state.usage=usage end
  return emit(state.device,state.role,"bindings",bindings)
end
local function summaries()
  for _,state in pairs(runtime) do summary(state) end
end
-- A single status event feeds Rules, the localized card and the web dashboard.
local function report(state,code,slot)
  local value=slot and slot .. " · " .. code or code
  state.lastStatus=value
  if state.status~=value and emit(state.device,state.role,"status",value) then state.status=value end
end
-- One-time upgrade from 1.1 records that stored the definition and counter only.
-- Check these before publishing this boot's bindings. There is no reliable
-- original timestamp in the old record, so don't substitute the time of boot.
local function legacyReader(device,role)
  local bindings
  return function(slot,meta,output)
    local function latest(cap,name)
      return device:get_latest_state("main",caps[cap],name)
    end
    if not bindings then bindings=latest(role,"bindings") or {} end
    local b=bindings[slot]
    if not b or b.kind~=meta.kind then return end
    if b.state~=nil then
      if b.state~=meta.key then return nil,b.state:match("^!([a-z_]+)$") end
    else
      if b.key~=meta.key then return end
      if b.status~="ready" then return nil,b.status end
    end
    if not meta.sequence or latest("sequence",slot)~=meta.sequence then return nil,"uncertain" end
    return (latest(output,slot))
  end
end
local function connect(d,role,key)
  if runtime[d.id] then return end
  d:online()
  webId=webId+1
  local state = {role=role,device=d,key=key,lastStatus="ready",webId=webSession.."-"..webId}
  -- Binding keys and their summary are shared by all slots of this child.
  function state.serial(job)
    Bridge.serial(queues,d.id,function()
      if bridge and runtime[d.id]==state and bridge.binding(d,role) then job() end
    end,log)
  end
  local storage={
    emit=function(kind,attribute,value) return emit(d,kind,attribute,value) end,
    changed=function() return summary(state) end,
    recover=legacyReader(d,role),
    load=function(k) return d:get_field(k) end,
    save=function(k,v) return d:set_field(k,v,persist) end
  }
  state.slots = Slots.new(role,storage,layout)
  storage.recover=nil
  function state.execute(name,args)
    local ok,reason=state.slots.execute(name,args)
    if ok then report(state,state.slots.health()) else report(state,reason or "failed",args[1]) end
    return ok,reason
  end
  function state.release(slot,key,revision)
    -- Never enqueue a destructive operation behind a pending command.
    if queues[d.id] then return "busy" end
    local result="conflict"
    state.serial(function()
      local row=state.slots.snapshot(slot)[slot]
      if row and row.key==key and row.revision==revision then
        result="failed"
        local ok,reason=state.execute("releaseSlot",{slot,key})
        result=ok and "released" or reason or "failed"
      end
    end)
    return result
  end
  runtime[d.id] = state
  emit(d,role,"protocolVersion",Slots.version)
  emit(d,role,"variableKey",key)
  report(state,state.slots.health())
  publish_guide(d,role)
  summary(state)
end

local function discover(driver, options, should_continue)
  if type(options) == "function" then should_continue = options end
  if parent or not should_continue or not should_continue() then return end
  for _,d in pairs(driver:get_devices()) do if d.device_network_id == network then return end end
  local now=os.time()
  if last_scan and now-last_scan < 30 then return end
  last_scan=now
  local ok, sent = pcall(driver.try_create_device,driver,{type="LAN",device_network_id=network,
    label=brand,profile="strc-slot-bridge",manufacturer=brand,model="Manager"})
  if not ok or sent == false then last_scan=nil end
end
-- Copy registrations once. Keep the parent-assigned keys, device IDs and
-- user labels. A 1.0 reading has no slot definition and must not be replayed.
local function migrate_registry(d)
  if d:get_field(registry) then return end
  local entries={}
  for key,old in pairs(d:get_field("strc.registry.v1") or {}) do
    if old.id and (old.kind=="state" or old.kind=="text") then
      local role=old.kind=="state" and "calculator" or "text"
      entries[key]={id=old.id,kind=role,label=old.label,unit="-"}
    end
  end
  d:set_field(registry,entries,persist)
end
local function upgrade(d,profile)
  local now=os.time()
  if updating[d.id] and now-updating[d.id]<10 then return end
  updating[d.id]=now
  local ok,result=pcall(d.try_update_metadata,d,{profile=profile})
  if not ok or result==false then
    updating[d.id]=nil
    log.warn("Rules Kit profile update failed: "..profile)
  end
end
-- Bridge.refresh checks the registry ID and assigned key before calling this.
local function identify(d,role)
  if supported(d,role) then updating[d.id]=nil; return true end
  if profiles[role] and not supported(d,"calculator") and not supported(d,"text") then
    upgrade(d,profiles[role])
  end
  return false
end
local function init(driver,d)
  if d.device_network_id == network then
    if parent then return end
    if not supported(d,"bridge") then
      upgrade(d,"strc-slot-bridge")
      return
    end
    updating[d.id]=nil
    migrate_registry(d)
    parent=d
    parent:online()
    -- Keep the original bridge.summary for API readers. Only send the separate
    -- app card when its counts change, including after a driver restart.
    local lastOverview
    bridge=Bridge.new(d,emit,identify,connect,{
      storage=registry,profiles=profiles,
      overview=function(calc,text)
        if not supported(d,"overview") then return end
        local value=("Calc %d · Text %d"):format(calc,text)
        if value~=lastOverview and emit(d,"overview","summary",value,true) then lastOverview=value end
      end,
      manufacturer=brand,models={calculator="Calc",text="Text"},
      titles={calculator="RK Calc ",text="RK Text "}
    })
    emit(parent,"bridge","protocolVersion",Slots.version)
    publish_guide(parent,"guide")
    web=Web.new(driver,function(url)
      return d==parent and emit(d,"address","url",url,true)
    end,function(path)
      if d==parent and bridge then return Dashboard.render(path,bridge,runtime) end
    end,function(target)
      if d==parent and bridge then return Dashboard.release(target,bridge,runtime) end
    end)
    web.update((driver.environment_info or {}).hub_ipv4)
  elseif not supported(d,"text") and not supported(d,"calculator") then return end
  driver:call_with_delay(1,function()
    if bridge then bridge.refresh(); summaries() end
  end)
end
local function removed(_,d)
  updating[d.id]=nil
  if d == parent then
    if web then web.close(); web=nil end
    parent,bridge,last_scan,runtime,queues=nil,nil,nil,{},{}
  elseif bridge then
    runtime[d.id]=nil
    bridge.removed(d)
    summaries()
  end
end
local function manage(kind)
  return function(driver,d,cmd)
    if d ~= parent or not bridge or not cmd or cmd.component ~= "main" then return end
    Bridge.serial(queues,d.id,function()
      if d ~= parent or not bridge then return end
      if kind == "refresh" then
        bridge.refresh(); summaries()
        if web then web.update((driver.environment_info or {}).hub_ipv4) end
      elseif kind == "create" then
        local a=Bridge.arguments({"key","kind","label","unit"},cmd.args,cmd.positional_args)
        if a then bridge.create(driver,table.unpack(a)) else emit(d,"bridge","status","등록 인자 오류") end
      else bridge.button(driver,kind) end
    end,log)
  end
end
local function child(role,name)
  return function(_,d,cmd)
    local state=runtime[d.id]
    if not state or state.role~=role or not cmd or cmd.component~="main" then return end
    local a=Bridge.arguments(Slots.commands[name],cmd.args,cmd.positional_args)
    if not a or not layout[a[1]] then
      report(state,"bad_arguments")
      return
    end
    if type(a[#a])=="table" then
      local copy={}
      for k,v in pairs(a[#a]) do copy[k]=v end
      a[#a]=copy
    end
    state.serial(function() state.execute(name,a) end)
  end
end
local handlers = {[caps.bridge]={addCalculator=manage("calculator"),addText=manage("text"),
  createChild=manage("create"),refreshChildren=manage("refresh")}}
for role, names in pairs(spec.roles) do
  handlers[caps[role]]={}
  for _,name in ipairs(names) do handlers[caps[role]][name]=child(role,name) end
  for _,name in ipairs(spec.management) do handlers[caps[role]][name]=child(role,name) end
end
Driver("strc-variables",{discovery=discover,lifecycle_handlers={init=init,added=init,infoChanged=init,
  removed=removed},capability_handlers=handlers,lan_info_changed_handler=function(_,ip)
    if web then web.update(ip) end
  end}):run()
