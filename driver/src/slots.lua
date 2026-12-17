-- Slot protocol 1.1. The adapter supplies device-local storage and event I/O.
local vars = require "variables"
local formula = require "formula"
local M = {
  version = "1.1",
  commands = {
    compute = {"slot","key","operation","label","unit","values"},
    formula = {"slot","key","expression","label","unit","values"},
    renderText = {"slot","key","operation","label","template","values"},
    renderMessage = {"slot","key","operation","label","title","body","values"},
    releaseSlot = {"slot","key"}
  }
}

local function good(s, size)
  return type(s) == "string" and #s <= size and s:find("%S") and not s:find("%c") and utf8.len(s)
end
local function evaluate(command, args, selector)
  local op, value = args[3], args[#args]
  if command=="compute" then return vars.calculate(op,value) end
  if command=="formula" then
    local out,err=formula.evaluate(op,value)
    if not out or not selector then return out,err end
    if selector=="bool" then
      if args[5]~="-" then return nil,"bad_unit" end
      if out.booleanResult==nil then return nil,"bad_formula" end
      return {boolResult=out.booleanResult}
    end
    local n=out.numberResult or (out.booleanResult and 1 or 0)
    local whole,frac=math.modf(n)
    if math.abs(frac)>=0.5 then whole=whole+(n<0 and -1 or 1) end
    if whole < -2147483648 or whole > 2147483647 then return nil,"nonfinite" end
    return {integerResult=math.tointeger(whole)}
  end
  if type(args[5]) ~= "string" then return nil, "bad_text" end
  if command == "renderText" then return vars.compose(op, {textResult=args[5]}, value, formula.templateNumber) end
  if type(args[6]) ~= "string" then return nil, "bad_text" end
  local result, err = vars.compose(op, {title=args[5], body=args[6]}, value, formula.templateNumber)
  if result then return {messageResult=result} end
  return nil, err
end

-- Keep counters across restart and release. Never restore a reading as a new event.
local function copy(t)
  local result = {}
  for k,v in pairs(t) do result[k]=v end
  return result
end
local function outputFor(kind)
  if kind=="boolean" then return "number" end
  if kind=="message" then return "notice" end
  if kind=="text" then return "content" end
  return kind
end
local function validValue(kind,v)
  if kind=="bool" then return type(v)=="boolean" end
  if kind=="boolean" then return v==0 or v==1 end
  if kind=="number" then return type(v)=="number" and v>-math.huge and v<math.huge end
  if kind=="integer" then return type(v)=="number" and v%1==0 and v>=-2147483648 and v<=2147483647 end
  if kind=="text" then return type(v)=="string" and #v>0 end
  return kind=="message" and type(v)=="table" and type(v.title)=="string" and #v.title>0
    and type(v.body)=="string" and #v.body>0
end
local function reading(meta,value,updated)
  if meta.kind=="message" then value={title=value.title,body=value.body} end
  return {key=meta.key,sequence=meta.sequence,value=value,updated=updated}
end
function M.new(role, io, layout)
  local self, variables, status = {}, {}, {}
  local function field(slot) return "strc.fixed." .. slot end
  local function save(slot,meta)
    local ok, saved = pcall(io.save,field(slot),meta)
    if not ok or saved == false then return false end
    variables[slot]=meta
    return true
  end
  local function restore(slot,meta)
    -- Earlier 1.1 records have no checkpoint. Only import a verified hub result.
    if meta.status==nil and meta.last==nil and io.recover then
      local ok,v,problem=pcall(io.recover,slot,meta,outputFor(meta.kind))
      if ok and validValue(meta.kind,v) then
        local restored=copy(meta)
        restored.last=reading(meta,v,nil)
        restored.status="ready"
        if not save(slot,restored) then return "uncertain" end
        return "ready"
      end
      if ok and problem and problem~="ready" then return problem end
    end
    if meta.status~="ready" then return meta.status or "stale" end
    local last=meta.last
    if type(last)~="table" or last.key~=meta.key or last.sequence~=meta.sequence or
        not validValue(meta.kind,last.value) or (last.updated~=nil and type(last.updated)~="number") then
      return "uncertain"
    end
    return "ready"
  end
  for slot in pairs(layout) do
    local meta=io.load(field(slot))
    if meta then
      -- Drop obsolete fields on the next save, without rewriting healthy slots at boot.
      if meta.definition~=nil or meta.visible~=nil then
        meta=copy(meta)
        meta.definition,meta.visible=nil,nil
      end
      variables[slot]=meta
      if meta.key then status[slot]=restore(slot,meta) end
    end
  end
  -- Keep a restored failure visible on the child card until its slot recovers.
  function self.health()
    local first
    for slot,code in pairs(status) do
      if code~="ready" and code~="stale" and (not first or slot<first) then first=slot end
    end
    if first then return status[first],first end
    return "ready"
  end
  function self.summary()
    local count, bindings = 0, {}
    for slot,m in pairs(variables) do
      if m.key then
        count=count+1
        -- Keys begin with a letter, so a failure cannot match a saved-value check.
        local code=status[slot] or "uncertain"
        bindings[slot]={state=code=="ready" and m.key or "!"..code,label=m.label,kind=m.kind,unit=m.unit}
      end
    end
    return count,bindings
  end
  -- A new reservation must not inherit an earlier result, even
  -- between the value and sequence events if a socket handler gets to run.
  function self.snapshot(only)
    local rows = {}
    for slot,m in pairs(variables) do
      if m.key and (not only or slot==only) then
        local r = type(m.last)=="table" and m.last
        local current = r and r.key == m.key and r.sequence == m.sequence
        local row = {key=m.key, label=m.label, unit=m.unit, revision=m.sequence or 0,
          kind=m.kind, status=status[slot] or "uncertain"}
        if r and r.key == m.key and type(r.updated)=="number" then row.updated = r.updated end
        if row.status == "ready" then
          if current then
            row.sequence = r.sequence
            row.value = type(r.value) == "table" and copy(r.value) or r.value
          else row.status = "uncertain" end
        end
        rows[slot] = row
      end
    end
    return rows
  end
  local function setStatus(slot,value,changed)
    if changed or status[slot]~=value then
      status[slot]=value
      return io.changed()
    end
    return true
  end
  local function release(slot,key)
    local m=variables[slot]
    if not m or m.key~=key then return nil,"conflict" end
    -- Manual only. The hub cannot check external Rule references.
    if not save(slot,{sequence=m.sequence,retired=key}) then return nil,"save_failed" end
    status[slot]=nil
    if io.changed()==false then return nil,"uncertain" end
    return true
  end
  local function publish(slot,key,label,kind,result,unit)
    local prev = variables[slot] or {}
    if prev.retired==key or (prev.key and (prev.key~=key or prev.kind~=kind or prev.unit~=unit)) then
      return nil,"conflict"
    end
    for other,m in pairs(variables) do
      if other~=slot and m.key==key then return nil,"conflict" end
    end
    local sequence = prev.sequence or 0
    if type(sequence)~="number" or sequence<0 or sequence>2147483647 or sequence%1~=0 then return nil,"bad_sequence" end
    sequence = sequence==2147483647 and 1 or sequence+1
    local meta={key=key,label=label,kind=kind,sequence=sequence,unit=unit,status="uncertain",last=prev.last}
    -- Reserve first. A failed device event can leave a gap but must never replay a counter.
    if not save(slot,meta) then return nil,"save_failed" end
    local attribute=slot
    if kind=="boolean" then result=result and 1 or 0 end
    local output=outputFor(kind)
    if not io.emit(output,attribute,result) then
      setStatus(slot,"uncertain",true)
      return nil,"uncertain"
    end
    if setStatus(slot,"ready",prev.label~=label)==false or not io.emit("sequence",attribute,sequence) then
      setStatus(slot,"uncertain",true)
      return nil,"uncertain"
    end
    -- Never change the reserved record in place. Until both events have succeeded,
    -- a restart must see an unconfirmed write, not an old or half-published value.
    local committed=copy(meta)
    committed.last=reading(meta,result,os.time())
    committed.status="ready"
    if not save(slot,committed) then
      setStatus(slot,"uncertain",true)
      return nil,"uncertain"
    end
    return true
  end
  function self.execute(command, args)
    local names=M.commands[command]
    if not names or type(args)~="table" or #args~=#names then return nil,"arity" end
    local slot,key=args[1],args[2]
    if not layout[slot] then return nil,"bad_slot" end
    if not good(key,32) or not key:match("^[A-Za-z][A-Za-z0-9_]*$") then return nil,"bad_key" end
    if command=="releaseSlot" then return release(slot,key) end
    if (role=="calculator") ~= (command=="compute" or command=="formula") then return nil,"bad_role" end
    if not good(args[4],48) then return nil,"bad_label" end
    if role=="calculator" and not good(args[5],16) then return nil,"bad_unit" end
    local selector
    if command=="formula" and type(args[3])=="string" then
      local prefix,expr=args[3]:match("^%s*(%a+)%((.*)%)%s*$")
      if prefix=="int" or prefix=="bool" then
        selector=prefix
        args=copy(args)
        args[3]=expr
      end
    end
    local output,err=evaluate(command,args,selector)
    if not output then
      local prev=variables[slot]
      if prev and prev.key==key and prev.status~=err then
        local failed=copy(prev)
        failed.status=err
        if not save(slot,failed) then err="save_failed" end
        setStatus(slot,err)
      end
      return nil,err
    end
    local attr,result=next(output)
    local kind=attr:match("^(%a+)Result$")
    return publish(slot,key,args[4],kind,result,role=="calculator" and args[5] or "-")
  end
  return self
end
return M
