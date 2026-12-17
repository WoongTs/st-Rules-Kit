local base = (arg[0]:match("^(.*[/\\])") or "") .. "../"
package.path = base .. "driver/src/?.lua"
local Slots, vars = require "slots",require "variables"
local layout = {}
for i=1,20 do
  local slot="var"..string.char(64+i)
  layout[slot]=slot
end
local function storage()
  local io = {store={},events={},results={},saves=0}
  function io.save(k,v)
    if io.block or io.rejectCommit and v.status=="ready" then return false end
    io.saves=io.saves+1
    io.store[k]=v
  end
  function io.load(k) return io.store[k] end
  function io.changed() return true end
  function io.emit(role,k,v)
    if io.fail == role then return false end
    io.events[#io.events+1] = {role,k,v}
    io.results[role.."."..k] = v
    return true
  end
  return io
end
local function reject(code, ok, reason)
  assert(not ok and reason == code, code .. " expected, got " .. tostring(reason))
end
local function state(engine,slot)
  local _,bindings=engine.summary()
  return bindings[slot] and bindings[slot].state
end
local c,t = storage(),storage()
local calc,text = Slots.new("calculator",c,layout),Slots.new("text",t,layout)
local avg = {"varA","rooms","mean","평균","C",{a=23.5,b=24}}
assert(calc.execute("compute", avg))
assert(c.store["strc.fixed.varA"].key=="rooms" and not c.store["strc.fixed.var01"])
assert(c.results["number.varA"]==23.75)
local saved=c.store["strc.fixed.varA"]
assert(saved.last.value==23.75 and saved.last.sequence==1)
saved.last.updated=1700000000
local fromDisk=Slots.new("calculator",c,layout).snapshot().varA
assert(fromDisk.status=="ready" and fromDisk.updated==1700000000 and fromDisk.value==23.75)
assert(#c.events==2 and c.saves==2)
local power = {"varB","tv","add","합계","W",{right=0,left=9}}
assert(calc.execute("compute",power))
assert(c.results["number.varA"]==23.75 and c.results["number.varB"]==9)
power[1]="varA"
reject("conflict",calc.execute("compute",power))
power[1]="varB"
power[3]="subtract"
assert(calc.execute("compute",power))
assert(calc.execute("formula",{"varB","tv","a - b","차이","W",{a=38,b=9}}))
assert(calc.execute("formula",{"varB","tv","input+1","보정","W",{input=10}}))
assert(c.results["number.varB"]==11 and c.results["sequence.varB"]==4)
assert(state(calc,"varB")=="tv" and calc.snapshot().varB.label=="보정")
reject("conflict",calc.execute("formula",{"varB","tv","x","Changed unit","kW",{x=0}}))
reject("conflict",calc.execute("formula",{"varB","tv","x>0","Changed kind","W",{x=1}}))
reject("conflict",calc.execute("formula",{"varB","other","x","Changed key","W",{x=1}}))
reject("bad_key",calc.execute("formula",{"varD","!stale","x","Reserved prefix","W",{x=1}}))
assert(c.results["number.varB"]==11 and c.results["sequence.varB"]==4)
local renders = 0
local original = vars.calculate
vars.calculate = function(...) renders=renders+1; return original(...) end
local msg = {"varA","rooms","mean","평균","평균 {{result:1}}도","{{left:1}} {{right:1}} {{result:2}} {{s}}",{left=23.5,right=24,s="{{left}}"}}
assert(text.execute("renderMessage",msg))
assert(renders==1)
local out = t.results["notice.varA"]
assert(out.title=="평균 23.8도" and out.body=="23.5 24.0 23.75 {{left}}")
local view=text.snapshot()
assert(view.varA.value.title==out.title and view.varA.updated)
view.varA.value.title="changed"
assert(text.snapshot().varA.value.title==out.title)
assert(text.execute("renderMessage",msg))
assert(t.results["sequence.varA"]==2)
assert(text.execute("renderText",{"varB","fan","none","습도","{{n:1}} {{e:1}} {{p:2}} {{x}}",{n=-0.01,e=2.25,p=1.5,x=false}}))
assert(t.results["content.varB"]=="0.0 2.2 1.50 false")
assert(t.results["sequence.varB"]==1)
local before = #t.events
local restored=Slots.new("text",t,layout)
local pair=restored.snapshot().varA
assert(pair.status=="ready" and pair.value.title==out.title and pair.value.body==out.body)
assert(pair.sequence==2 and pair.updated==text.snapshot().varA.updated)
pair.value.body="changed"
assert(restored.snapshot().varA.value.body==out.body and #t.events==before)
msg[6]="{{result:4}}"
reject("bad_token",text.execute("renderMessage",msg))
assert(#t.events==before)
assert(not vars.renderText("{{n:1}}",{n=1}))
local restarted = Slots.new("text",t,layout)
local _,bindings=restarted.summary()
assert(bindings.varA.state=="!bad_token" and #t.events==before)
assert(restarted.snapshot().varA.key=="rooms" and restarted.snapshot().varA.status=="bad_token")
assert(not restarted.snapshot().varA.value and restarted.snapshot().varA.updated==pair.updated)
assert(t.store["strc.fixed.varA"].last.value.body==out.body)
assert(bindings.varB.state=="fan" and restarted.snapshot().varB.value=="0.0 2.2 1.50 false")
msg[5],msg[6]="새 제목","값 {{result:0}} {{s}}"
assert(restarted.execute("renderMessage",msg))
assert(state(restarted,"varA")=="rooms" and restarted.snapshot().varA.value.title=="새 제목")
assert(t.results["sequence.varA"]==3)
t.fail="notice"
reject("uncertain",restarted.execute("renderMessage",msg))
assert(restarted.snapshot().varA.status=="uncertain" and not restarted.snapshot().varA.value)
assert(state(restarted,"varA")=="!uncertain")
assert(t.results["sequence.varA"]==3)
local failedOutput=Slots.new("text",t,layout).snapshot().varA
assert(failedOutput.status=="uncertain" and not failedOutput.value)
assert(t.store["strc.fixed.varA"].last.sequence==3)
t.fail=nil
assert(restarted.execute("renderMessage",msg))
assert(t.results["sequence.varA"]==5)
t.fail="sequence"
reject("uncertain",restarted.execute("renderMessage",msg))
assert(restarted.snapshot().varA.status=="uncertain" and not restarted.snapshot().varA.value)
local failedSeq=Slots.new("text",t,layout).snapshot().varA
assert(failedSeq.status=="uncertain" and not failedSeq.value and failedSeq.revision==6)
assert(t.store["strc.fixed.varA"].last.sequence==5)
t.fail=nil
t.block=true
reject("save_failed",restarted.execute("renderMessage",msg))
assert(t.results["sequence.varA"]==5)
t.block=false
local req = {"varT","power","add","전력","합계 {{result:0}}W",{left=0,right=9}}
assert(restarted.execute("renderText",req))
assert(t.results["content.varT"]=="합계 9W")
assert(restarted.execute("renderText",{"varT","power","none","전력","사용량 {{watts}} W",{watts=12}}))
assert(t.results["content.varT"]=="사용량 12 W" and t.results["sequence.varT"]==2)
reject("conflict",restarted.execute("renderMessage",{"varT","power","none","전력","제목","본문",{}}))
assert(not t.store["strc.fixed.varT"].definition and t.results["sequence.varT"]==2)
local cmp={"varT","diff","(a+b)/2-c >= 5","비교","-",{a=18,b=12,c=11}}
assert(calc.execute("formula",cmp))
assert(c.results["number.varT"]==0)
cmp[6].c=10
assert(calc.execute("formula",cmp))
assert(c.results["number.varT"]==1 and c.results["sequence.varT"]==2)
local count,meta=calc.summary()
assert(count==3 and meta.varT.kind=="boolean" and meta.varA.unit=="C")
assert(meta.varT.state=="diff" and meta.varT.key==nil and meta.varT.status==nil and meta.varT.visible==nil)
assert(not Slots.commands.setVisible)
local remembered=Slots.new("calculator",c,layout).snapshot().varT
assert(remembered.visible==nil and remembered.value==1 and remembered.kind=="boolean")
reject("conflict",calc.execute("releaseSlot",{"varT","other"}))
local last=#c.events
assert(calc.execute("releaseSlot",{"varT","diff"}))
assert(#c.events==last and calc.summary()==2 and state(calc,"varT")==nil)
local again=Slots.new("calculator",c,layout)
assert(not again.snapshot().varT and not c.store["strc.fixed.varT"].last)
reject("conflict",again.execute("formula",cmp))
cmp[2]="newDiff"
assert(again.execute("formula",cmp))
assert(c.results["sequence.varT"]==3)
cmp[1]="varD"
reject("conflict",again.execute("formula",cmp))
for _,s in ipairs({"temp01","var00","var01","var20","var21","varU","vara","var1"}) do
  cmp[1]=s
  reject("bad_slot",again.execute("formula",cmp))
end
assert(not Slots.commands.ack)
local extra=storage()
local typed=Slots.new("calculator",extra,layout)
local rounded={"varC","level","int(x)","Level","-",{x=64.5}}
assert(typed.execute("formula",rounded))
assert(extra.results["integer.varC"]==65 and math.type(extra.results["integer.varC"])=="integer")
assert(extra.store["strc.fixed.varC"].definition==nil and extra.store["strc.fixed.varC"].visible==nil)
rounded[3]="x"
assert(not extra.results["number.varC"])
reject("conflict",typed.execute("formula",rounded))
assert(typed.execute("formula",{"varD","delta","int(left/right)","Delta","-",{left=-3,right=2}}))
assert(extra.results["integer.varD"]==-2)
local check={"varE","test","bool(x > 0)","Test","-",{x=0}}
assert(typed.execute("formula",check))
assert(extra.results["bool.varE"]==false and typed.snapshot().varE.value==false)
check[6].x=1
assert(typed.execute("formula",check))
assert(extra.results["bool.varE"]==true and extra.results["sequence.varE"]==2)
assert(typed.execute("formula",{"varE","test","bool(x > 0)","Test","-",{x=-1}}))
assert(extra.results["bool.varE"]==false and extra.results["sequence.varE"]==3)
reject("bad_formula",typed.execute("formula",{"varF","f","bool(x)","F","-",{x=0}}))
reject("nonfinite",typed.execute("formula",{"varF","f","int(x)","F","-",{x=2147483648}}))
assert(not Slots.commands.formulaInteger and not Slots.commands.formulaBoolean and not Slots.commands.computeInteger)
local typedRestore=Slots.new("calculator",extra,layout).snapshot()
assert(typedRestore.varC.status=="ready" and typedRestore.varC.value==65 and typedRestore.varD.value==-2)
assert(typedRestore.varE.status=="ready" and typedRestore.varE.value==false and typedRestore.varE.sequence==3)
do
  -- A pre-change checkpoint must survive unchanged. No formula match or replay is required.
  local io=storage()
  io.store["strc.fixed.varC"]={key="level",label="Level",kind="integer",unit="-",status="ready",
    definition="formulaInteger;1:x;1:-;x",visible=false,sequence=7,
    last={key="level",value=65,sequence=7,updated=1700000000}}
  local old=Slots.new("calculator",io,layout)
  assert(io.saves==0 and #io.events==0 and state(old,"varC")=="level")
  local row=old.snapshot().varC
  assert(row.value==65 and row.updated==1700000000 and row.visible==nil)
  assert(old.execute("formula",{"varC","level","int(y / 2)","Level","-",{y=20}}))
  local updated=io.store["strc.fixed.varC"]
  assert(updated.last.value==10 and updated.sequence==8 and updated.definition==nil and updated.visible==nil)
end
do
  local io=storage()
  local a=Slots.new("calculator",io,layout)
  local values={"varC","level","int(x)","Level","-",{x=0}}
  assert(a.execute("formula",values))
  local function restart() return Slots.new("calculator",io,layout).snapshot().varC end
  assert(restart().value==0)
  -- Stop after reserving the next sequence, before either event is accepted.
  local emit=io.emit
  function io.emit(role,k,v)
    local row=restart()
    assert(row.status=="uncertain" and row.value==nil and row.revision==2)
    return emit(role,k,v)
  end
  values[6].x=100
  io.rejectCommit=true
  reject("uncertain",a.execute("formula",values))
  assert(restart().status=="uncertain" and restart().value==nil)
  assert(io.store["strc.fixed.varC"].last.value==0 and io.results["sequence.varC"]==2)
  io.emit,io.rejectCommit=emit,false
  assert(a.execute("formula",values))
  assert(restart().value==100 and restart().sequence==3)
  local meta=io.store["strc.fixed.varC"]
  meta.last.sequence=2
  assert(restart().status=="uncertain" and restart().value==nil)
  meta.last.sequence,meta.last.key=3,"wrong"
  assert(restart().status=="uncertain" and restart().value==nil)
  meta.last.key,meta.last.value="level",false
  assert(restart().status=="uncertain" and restart().value==nil)
  meta.status,meta.last=nil,nil
  assert(restart().status=="stale" and restart().value==nil)
  assert(state(Slots.new("calculator",io,layout),"varC")=="!stale")
end
-- A command publishes one result and one completion, regardless of input count.
do
  local io = storage()
  local engine = Slots.new("calculator",io,layout)
  local function calculate(op,values)
    return engine.execute("compute",{"varA","load",op,"Load","-",values})
  end
  for op,result in pairs({mean=10/3,add=10,multiply=-18,min=-1,max=9}) do
    local start = #io.events
    assert(calculate(op,{pc=2,light=-1,display=9}))
    assert(#io.events==start+2 and io.results["number.varA"]==result)
  end
  local seq=io.results["sequence.varA"]
  reject("arity",calculate("divide",{left=3,right=1,a=2}))
  reject("arity",calculate("subtract",{x=2,y=1}))
  reject("not_number",calculate("max",{a=0,b=1,c=false}))
  assert(state(engine,"varA")=="!not_number" and io.results["sequence.varA"]==seq)
  assert(calculate("min",{a=5,b=0,c=4}) and io.results["number.varA"]==0)
  assert(state(engine,"varA")=="load" and io.results["sequence.varA"]==seq+1)
  assert(calculate("add",{c=1,b=-1e20,a=1e20}) and io.results["number.varA"]==1)
  assert(calculate("mean",{a=1e308,b=1e308,c=1e308}) and io.results["number.varA"]==1e308)
  local limit = 0x1.fffffffffffffp+1023
  assert(calculate("mean",{a=limit,b=limit,c=limit}) and io.results["number.varA"]==limit)
  reject("nonfinite",calculate("multiply",{a=1e308,b=2,c=1}))
  assert(engine.execute("formula",{"varB","level","int(clamp(mean(a,b,c),0,100))","Level","-",{a=85,b=112,c=133}}))
  assert(io.results["integer.varB"]==100)
  assert(engine.execute("formula",{"varC","check","bool(abs(x-y) >= 2)","Check","-",{x=1,y=5}}))
  assert(io.results["bool.varC"]==true)
  local composer = Slots.new("text",storage(),layout)
  assert(composer.execute("renderText",{"varA","report","max","Report","{{result}} / {{limit}}",{left=38,right=7,limit=100}}))
  assert(composer.snapshot().varA.value=="38 / 100")
end

do
  local io = storage()
  local composer = Slots.new("text",io,layout)
  local function render(template,values,operation)
    return composer.execute("renderText",{"varF","report",operation or "none","Report",template,values})
  end
  local function message(a,b,c)
    return composer.execute("renderMessage",{"varT","summary","none","Summary",
      "{{room}} {{mean(a,b):1}}%", "{{max(b,c)}}% {{flag}}",
      {a=a,b=b,c=c,room="{{1/0}}",flag=false}})
  end
  local report="평균 {{mean(a,b,c):0}}%, 최고 {{max(a,b,c):0}}%"
  assert(render(report,{a=45,b=55,c=65}))
  assert(io.results["content.varF"]=="평균 55%, 최고 65%")
  assert(render(report,{a=0,b=0,c=0}))
  assert(io.results["content.varF"]=="평균 0%, 최고 0%" and io.results["sequence.varF"]==2)
  assert(render("{{max(a,b,c) - min(a,b,c):1}} / {{abs(a-b) / 4:2}}",{a=45,b=55,c=65}))
  assert(io.results["content.varF"]=="20.0 / 2.50")
  assert(render("{{clamp((a+b)*2,0,100):3}} {{-c:1}}",{a=30,b=40,c=0}))
  assert(io.results["content.varF"]=="100.000 0.0")
  assert(render("{{result}} {{left + right + extra:0}}",{left=2,right=4,extra=6},"mean"))
  assert(io.results["content.varF"]=="3 12")
  assert(message(45,55,65))
  local notice=io.results["notice.varT"]
  assert(notice.title=="{{1/0}} 50.0%" and notice.body=="65% false")
  local before=#io.events
  reject("unbound",message(45,55,nil))
  assert(#io.events==before and io.results["sequence.varT"]==1)
  assert(state(composer,"varT")=="!unbound")
  for _,source in ipairs({"a>b","int(3)","bool(a>b)","argmax(a,b)","max(3)","(1+2",
      string.rep("1+",32).."1",string.rep("(",9).."1"..string.rep(")",9),string.rep(" ",256).."1"}) do
    reject("bad_formula",render("{{"..source.."}}",{}))
  end
  for _,source in ipairs({"","a+b:4","1+2:","a:1:2","{x}"}) do
    reject("bad_token",render("{{"..source.."}}",{}))
  end
  reject("unbound",render(report,{a=45,b=55}))
  reject("not_number",render(report,{a=45,b="55",c=65}))
  reject("unused_key",render("{{a+b}}",{a=45,b=55,c=0}))
  reject("divide_by_zero",render("{{10/0}}",{}))
  reject("nonfinite",render("{{a*2}}",{a=1e308}))
  assert(#io.events==before and io.results["sequence.varF"]==5)
  assert(render(report,{a=45,b=55,c=65}))
  assert(io.results["sequence.varF"]==6)
  assert(Slots.new("text",io,layout).snapshot().varF.value=="평균 55%, 최고 65%")
end

local f = require "formula"
local function num(src,v) return assert(f.evaluate(src,v or {})).numberResult end
assert(num("-(3+2)*4 + 10/2")==-15)
assert(num("6-2-1")==3 and num("5*2+3*4")==22)
assert(num("x+x",{x=5})==10 and num("x + x",{x=7})==14)
assert(num("2*max(-7,min(-2,-3),-5)+abs(-1)")==-5)
assert(num("clamp(10,4,4)")==4 and num("clamp(-3,0,5)")==0)
assert(num("min + min(2,4)",{min=5})==7)
assert(num("mean(a,b,c)",{a=0,b=1,c=8})==3 and num("mean(a,b,c)",{a=1,b=2,c=3})==2)
reject("unbound",f.evaluate("mean(a,b,c)",{a=1,b=2}))
reject("unused_key",f.evaluate("max(a,b)",{a=1,b=2,c=3}))
reject("divide_by_zero",f.evaluate("min(0,1/0)",{}))
for _,s in ipairs({"min(3)","max()","mean(1,)","abs(1,2)","clamp(1,3,2)","clamp(1,2)",
    "if(x>0,1,2)","max(a>b,1)","sum(1,2)",string.rep("abs(",9).."1"..string.rep(")",9)}) do
  reject("bad_formula",f.evaluate(s,{}))
end
reject("divide_by_zero",f.evaluate("5 / 0",{}))
for _,s in ipairs({"1 < 2 < 3", "a=1","os.exit()","(1","(1)+(2))","1 2","1..2","-","1^2",string.rep("(",16).."1"..string.rep(")",16)}) do
  reject("bad_formula",f.evaluate(s,{}))
end
print("PASS: slots, cold start, failures, arithmetic, cached formulas, text, messages, formatting, sequence isolation")
