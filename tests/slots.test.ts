import { expect, test } from "vitest";
import { evaluateSlot, previewSlot, previewSlotRelease, inspectSlotReferences, type SlotEvidence } from "../lib/slots.ts";
import { slotAddress, ids } from "../lib/slot-model.ts";
import type { SourceFact } from "../lib/authoring.ts";
const facts:SourceFact[] = ["living","bed"].map((deviceId,i)=>({
  deviceId, component:"main",capability:"temperatureMeasurement",attribute:"temperature",
  value:i ? 24 : 23.5, type:"number",quantity:"temperature",unit:"C"
}));
const dest:SlotEvidence={
  deviceId:"text",parentDeviceId:"bridge",role:"text",variableKey:"text1",
  registration:{role:"text",bridgeId:"bridge",childId:"text",key:"text1"},
  protocolVersion:"1.1",capabilityId:ids.text,capabilityVersion:1,slots:{varA:null,varT:null}
};
const calc:SlotEvidence={...dest,deviceId:"calc",role:"calculator",capabilityId:ids.calculator,
  registration:{...dest.registration,childId:"calc",role:"calculator"}};
const device = (id:string)=>({ device:{devices:[id],component:"main",capability:"temperatureMeasurement",attribute:"temperature",trigger:"Never"} });
function write(expr:string, map:object, unit="-", key="level", command="formula") {
  return {command:{devices:[calc.deviceId],commands:[{component:"main",capability:ids.calculator,command,
    arguments:[...["varA",key,expr,"Value",unit].map(string=>({string})),{map}]}]}};
}
const withWarning=(code:string)=>({ok:true,warnings:expect.arrayContaining([expect.objectContaining({code})])});
function sample(slot="varA") {
  const prefix=[slot,"rooms","mean","요약","평균 {{result:1}}도","{{left:1}}+{{right:1}} → {{result:2}}"];
  const map={left:device("living"), right:device("bed")};
  return {command:{devices:["text"],commands:[{capability:ids.text,component:"main",command:"renderMessage",
    arguments:[...prefix.map(string=>({string})),{map}]}]}};
}
test("typed outputs share calculator slots and retain false and zero",()=>{
  const calc={...dest,role:"calculator" as const,capabilityId:ids.calculator,
    registration:{...dest.registration,role:"calculator" as const}};
  const run=(cmd:string,expr:string,x:number)=>previewSlot({command:{devices:[calc.deviceId],commands:[{
    component:"main",capability:ids.calculator,command:cmd,
    arguments:[...["varA","key",expr,"Test","-"].map(string=>({string})),{map:{x:{decimal:x}}}]
  }]}},calc,[]);
  expect(run("formula","bool(x > 0)",0)).toMatchObject({ok:true,published:false,address:{result:{capability:ids.bool}}});
  expect(run("formula","bool(x)",0)).toMatchObject({ok:false,error:"bad_formula"});
  expect(run("formula","int(x)",64.5)).toMatchObject({ok:true,published:65,address:{result:{capability:ids.integer}}});
  expect(run("formula","bool(x > 0)",1)).toMatchObject({ok:true,published:true});
  expect(run("formula","x > 0",0)).toMatchObject({ok:true,published:0,address:{result:{capability:ids.number}}});
  expect(run("formula","int(x)",-1.5)).toMatchObject({ok:true,published:-2,address:{result:{capability:ids.integer}}});
  expect(run("formula","int(x)",2147483648)).toMatchObject({ok:false,error:"nonfinite"});
  expect(evaluateSlot("calculator","formula",["varA","aim","int((a+b)/2)","Test","-",{a:64,b:65}])).toMatchObject({ok:true,value:{numberResult:65}});
});
test("slot authoring uses evidence, names, units and existing reservations",()=>{
  const r=previewSlot(sample(),dest,facts,{expectedUnits:{result:"C"}});
  expect(r).toMatchObject({ok:true,value:{title:"평균 23.8도",body:"23.5+24.0 → 23.75"}});
  if (!r.ok) throw Error();
  expect(r.binding).toEqual({state:"rooms",label:"요약",kind:"message",unit:"-"});
  const bound={...dest,slots:{varA:r.binding}};
  expect(previewSlot(sample(),bound,facts)).toMatchObject({ok:true});
  const changed=sample();
  changed.command.commands[0].arguments[4]={string:"수정 {{result}}"};
  expect(previewSlot(changed,bound,facts)).toMatchObject({ok:true,value:{title:"수정 23.75"}});
  const plain={command:{devices:["text"],commands:[{component:"main",capability:ids.text,command:"renderText",
    arguments:[...["varA","rooms","add","온도","{{result:1}} C"].map(string=>({string})),
      {map:{left:device("living"),right:{decimal:0.5}}}]}]}};
  expect(previewSlot(plain,bound,facts)).toMatchObject({error:"conflict"});
  expect(previewSlot(plain,dest,facts,{expectedUnits:{result:"C"}})).toMatchObject({published:"24.0 C",binding:{kind:"text"}});
  expect(previewSlot(sample(),dest,[facts[0],{...facts[1],unit:"F"}])).toMatchObject(withWarning("unit_mismatch"));
  expect(previewSlot(sample(),dest,[facts[0]])).toMatchObject({error:"unknown_source"});
  expect(previewSlot(sample(),dest,facts,{expectedUnits:{result:"W"}})).toMatchObject(withWarning("display_unit_mismatch"));
  expect(previewSlot(sample("temp01"),dest,facts)).toMatchObject({error:"bad_slot"});
  for (const slot of ["var01","var20","varU","vara"]) {
    expect(previewSlot(sample(slot),{...dest,slots:{[slot]:null}},facts)).toMatchObject({error:"bad_slot"});
    expect(()=>slotAddress("text",slot)).toThrow("bad_slot");
  }
  expect(previewSlot(sample(),{...dest,protocolVersion:"1.0"},facts)).toMatchObject({error:"unverified_version"});
});
test("a reservation follows its key, output kind and unit across alternate inputs and expressions",()=>{
  const first=previewSlot(write("int(x)",{x:{integer:65}}),calc,[]);
  if(!first.ok) throw Error(first.error);
  const bound={...calc,slots:{varA:first.binding}};
  expect(first.binding).toEqual({state:"level",kind:"integer",label:"Value",unit:"-"});
  expect(previewSlot(write("int(x)",{x:{integer:0}}),bound,[])).toMatchObject({published:0});
  expect(previewSlot(write("int(y * 2)",{y:{integer:5}}),bound,[])).toMatchObject({published:10});
  for(const [expr,unit,key] of [["x","-","level"],["int(x)","W","level"],["int(x)","-","other"]])
    expect(previewSlot(write(expr,{x:{integer:1}},unit,key),bound,[])).toMatchObject({error:"conflict"});
  const sensor=previewSlot(write("x",{x:device("living")},"C"),calc,facts);
  if(!sensor.ok) throw Error(sensor.error);
  const sameKind={...calc,slots:{varA:sensor.binding}};
  expect(previewSlot(write("y",{y:device("bed")},"C"),sameKind,facts)).toMatchObject({published:24});
  expect(previewSlot(write("mean",{left:device("bed"),right:device("living")},"C","level","compute"),
    sameKind,facts)).toMatchObject({published:23.75});
  expect(previewSlot(write("x>0",{x:{integer:1}}),calc,[])).toMatchObject({binding:{kind:"boolean"}});
  expect(previewSlot(write("bool(x>0)",{x:{integer:1}}),calc,[])).toMatchObject({binding:{kind:"bool"}});
});
test("a lux to brightness formula preserves the declared output unit and reports a warning",()=>{
  const lux={...device("hall").device,capability:"illuminanceMeasurement",attribute:"illuminance"};
  const reading={...facts[0],deviceId:"hall",capability:lux.capability,attribute:lux.attribute,quantity:"illuminance",unit:"lux",value:300};
  const rule=write("int(clamp(10 + (lux - 30) * 0.2, 10, 100))",{lux:{device:lux}},"%");
  expect(previewSlot(rule,calc,[reading])).toMatchObject({...withWarning("unit_mismatch"),published:64,binding:{kind:"integer",unit:"%"}});
  expect(previewSlot(write("x / 0",{x:{device:lux}},"%"),calc,[reading])).toMatchObject({ok:false,error:"divide_by_zero"});
});
test("scalar offsets inherit the sensor unit, missing or mismatched metadata warns",()=>{
  const x=device("living"), y=device("bed");
  for(const [expr,result] of [["x - 2",21.5],["2 + x",25.5],["30 - x",6.5]] as const) {
    const value=previewSlot(write(expr,{x},"C"),calc,facts);
    expect(value).toMatchObject({ok:true,published:result,warnings:expect.arrayContaining([{code:"assumed_constant_unit",path:"arguments[2]"}])});
  }
  const left=x, right={decimal:0.5};
  expect(previewSlot(write("add",{left,right},"C","level","compute"),calc,facts)).toMatchObject({published:24});
  expect(previewSlot(write("x + adjust",{x,adjust:right},"C"),calc,facts)).toMatchObject({published:24});
  expect(previewSlot(write("x + 2",{x},"F"),calc,facts)).toMatchObject(withWarning("unit_mismatch"));
  const sum=write("x + y",{x,y},"C");
  expect(previewSlot(sum,calc,[facts[0],{...facts[1],quantity:"humidity"}])).toMatchObject(withWarning("quantity_mismatch"));
  expect(previewSlot(sum,calc,[facts[0],{...facts[1],quantity:undefined,unit:"F"}])).toMatchObject(withWarning("unit_mismatch"));
  expect(previewSlot(sum,calc,[facts[0],{...facts[1],unit:undefined,quantity:"humidity"}])).toMatchObject(withWarning("quantity_mismatch"));
  expect(previewSlot(sum,calc,[facts[0],{...facts[1],unit:"?",quantity:"unknown"}])).toMatchObject({
    ok:true,published:47.5,warnings:expect.arrayContaining([expect.objectContaining({code:"missing_quantity_or_unit"})])
  });
});
test("compute uses the entire numeric map except for ordered binary operations",()=>{
  const run=(op:string,values:object)=>evaluateSlot("calculator","compute",["varA","load",op,"Load","-",values]);
  for(const [op,numberResult] of Object.entries({mean:10/3,add:10,multiply:-18,min:-1,max:9})){
    expect(run(op,{pc:2,light:-1,display:9})).toMatchObject({ok:true,value:{numberResult}});
    expect(run(op,{pc:2})).toMatchObject({error:"arity"});
    expect(run(op,{a:2,b:0,c:"4"})).toMatchObject({error:"not_number"});
  }
  expect(run("add",{c:1,b:-1e20,a:1e20})).toMatchObject({value:{numberResult:1}});
  expect(run("mean",{a:1e308,b:1e308,c:1e308})).toMatchObject({value:{numberResult:1e308}});
  const limit=Number.MAX_VALUE;
  expect(run("mean",{a:limit,b:limit,c:limit})).toMatchObject({value:{numberResult:limit}});
  expect(run("multiply",{a:1e308,b:2,c:1})).toMatchObject({error:"nonfinite"});
  expect(run("divide",{left:8,right:2,extra:1})).toMatchObject({error:"arity"});
  expect(run("subtract",{a:2,b:1})).toMatchObject({error:"arity"});
  expect(run("divide",{right:2,left:8})).toMatchObject({value:{numberResult:4}});
  const inputs={left:38,right:7,limit:100};
  for(const [op,value] of [["add",45],["max",38],["min",7]] as const){
    const msg=evaluateSlot("text","renderMessage",["varA","load",op,"Load","{{result}} W","Limit {{limit}}",inputs]);
    expect(msg).toMatchObject({value:{title:value+" W",body:"Limit 100"}});
  }
});

test("nested functions preserve typed results, comparison boundaries and input validation",()=>{
  const run=(expr:string,raw:object={})=>evaluateSlot("calculator","formula",["varA","calc",expr,"Calc","-",raw]);
  expect(run("2*max(-7,min(-2,-3),-5)+abs(-1)")).toMatchObject({value:{numberResult:-5}});
  expect(run("min + min(2,4)",{min:5})).toMatchObject({value:{numberResult:7}});
  expect(run("int(clamp(mean(a,b,c),0,100))",{a:85,b:112,c:133})).toMatchObject({value:{numberResult:100}});
  expect(run("bool(abs(x-y) >= 2)",{x:3,y:4})).toMatchObject({value:{booleanResult:false}});
  expect(run("clamp(-3,0,5)")).toMatchObject({value:{numberResult:0}});
  expect(run("clamp(10,4,4)")).toMatchObject({value:{numberResult:4}});
  expect(run("mean(a,b,c)",{a:1,b:2})).toMatchObject({error:"unbound"});
  expect(run("max(a,b)",{a:1,b:2,c:3})).toMatchObject({error:"unused_key"});
  for (const s of ["min(3)","max()","mean(1,)","abs(1,2)","clamp(1,3,2)","clamp(1,2)",
    "if(x>0,1,2)","max(a>b,1)","sum(1,2)","abs(".repeat(9)+"1"+")".repeat(9)]) {
    expect(run(s),s).toMatchObject({error:"bad_formula"});
  }
});

test("preview checks later measurements, ignores display keys and flags declared product units",()=>{
  const map={a:device("living"),b:device("bed"),c:device("other")};
  const mixed=[...facts,{...facts[0],deviceId:"other",unit:"F",value:30}];
  expect(previewSlot(write("clamp(a,c,b)",map,"C"),calc,mixed)).toMatchObject({ok:false,error:"bad_formula"});
  for(const op of ["add","mean","min","max"]){
    expect(previewSlot(write(op,map,"C","level","compute"),calc,mixed)).toMatchObject(withWarning("unit_mismatch"));
  }
  for(const expr of ["mean(a,b,c)","max(a,min(b,c))","clamp(a,b,c)"]){
    expect(previewSlot(write(expr,map,"C"),calc,mixed)).toMatchObject(withWarning("unit_mismatch"));
  }
  const constants={a:device("living"),b:{decimal:0.5},c:{integer:2}};
  expect(previewSlot(write("multiply",constants,"C","level","compute"),calc,facts)).toMatchObject({published:23.5});
  const energyFacts:SourceFact[]=[
    {...facts[0],capability:"powerMeter",attribute:"power",quantity:"power",unit:"W",value:80},
    {...facts[1],capability:"duration",attribute:"hours",quantity:"time",unit:"h",value:3}
  ];
  const [power,duration]=energyFacts.map(({deviceId,component,capability,attribute})=>
    ({device:{devices:[deviceId],component,capability,attribute,trigger:"Never"}}));
  const prod=previewSlot(write("multiply",{power,duration,factor:{decimal:0.5}},"Wh","level","compute"),calc,energyFacts);
  expect(prod).toMatchObject({ok:true,published:120,binding:{unit:"Wh"},warnings:expect.arrayContaining([expect.objectContaining({code:"unverified_product_unit"})])});
  expect(previewSlot(write("abs(a-25)",{a:map.a},"C"),calc,facts)).toMatchObject({published:1.5});
  const bounded=previewSlot(write("int(clamp(mean(a,b),10,30))",{a:map.a,b:map.b},"C"),calc,facts);
  expect(bounded).toMatchObject({published:24,binding:{kind:"integer",unit:"C"},warnings:expect.arrayContaining([expect.objectContaining({code:"assumed_constant_unit"})])});
});

test("quantity checks apply to arithmetic and formulas before rendering",()=>{
  const measures=new Map([["left",{unit:"%",quantity:"relativeHumidity"}],["right",{unit:"%",quantity:"relativeHumidity"}]]);
  const calc=(command:string,op:string,unit:string)=>evaluateSlot("calculator",command,
    ["varA","fan",op,"차이",unit,{left:44,right:50}],measures);
  expect(calc("compute","subtract","%p")).toMatchObject({value:{numberResult:-6}});
  expect(calc("compute","subtract","%")).toMatchObject({ok:true,value:{numberResult:-6}});
  expect(calc("formula","left - right <= 5","-")).toMatchObject({value:{booleanResult:true}});
  expect(calc("formula","left / right","-")).toMatchObject({value:{numberResult:0.88}});
  const warnings:string[]=[];
  expect(evaluateSlot("calculator","formula",["varA","product","left * right","Product","-",{left:44,right:50}],measures,
    code=>warnings.push(code))).toMatchObject({ok:true,value:{numberResult:2200}});
  expect(warnings).toContain("unverified_product_unit");
});
test("text formulas share inputs, formatting and the original label values",()=>{
  const readings={a:45,b:55,c:65};
  const render=(template:string,inputs:object=readings,op="none")=>
    evaluateSlot("text","renderText",["varA","report",op,"Report",template,inputs]);
  expect(render("평균 {{mean(a,b,c):0}}%, 최고 {{max(a,b,c):0}}%")).toMatchObject({
    ok:true,value:{textResult:"평균 55%, 최고 65%"}
  });
  expect(render("{{max(a,b,c) - min(a,b,c):1}} / {{abs(a-b) / 4:2}}")).toMatchObject({
    value:{textResult:"20.0 / 2.50"}
  });
  expect(render("{{clamp((a+b)*2,0,100):3}} {{-c:1}}",{a:30,b:40,c:0}))
    .toMatchObject({value:{textResult:"100.000 0.0"}});
  expect(render("{{result}} {{left + right + extra:0}}",{left:2,right:4,extra:6},"mean"))
    .toMatchObject({value:{textResult:"3 12"}});
  const pair=evaluateSlot("text","renderMessage",["varT","summary","none","Summary",
    "{{room}} {{mean(a,b):1}}%", "{{max(b,c)}}% {{flag}}",
    {...readings,room:"{{1/0}}",flag:false}]);
  expect(pair).toMatchObject({ok:true,value:{title:"{{1/0}} 50.0%",body:"65% false"}});
});

test("template formulas enforce numeric grammar and validate all fields together",()=>{
  const run=(source:string,values:object={})=>evaluateSlot("text","renderText",
    ["varA","summary","none","Summary","{{"+source+"}}",values]);
  for (const source of ["a>b","int(3)","bool(a>b)","argmax(a,b)","max(3)","(1+2",
      "1+".repeat(32)+"1","(".repeat(9)+"1"+")".repeat(9)," ".repeat(256)+"1"])
    expect(run(source),source).toEqual({ok:false,error:"bad_formula"});
  for(const source of ["","a+b:4","1+2:","a:1:2","{x}"])
    expect(run(source),source).toEqual({ok:false,error:"bad_token"});
  expect(run("mean(a,b,c)",{a:45,b:55})).toEqual({ok:false,error:"unbound"});
  expect(run("mean(a,b)",{a:45,b:"55"})).toEqual({ok:false,error:"not_number"});
  expect(run("a+b",{a:45,b:55,c:0})).toEqual({ok:false,error:"unused_key"});
  expect(run("10/0")).toEqual({ok:false,error:"divide_by_zero"});
  expect(run("a*2",{a:1e308})).toEqual({ok:false,error:"nonfinite"});
  const pair=evaluateSlot("text","renderMessage",["varT","summary","none","Summary",
    "평균 {{mean(a,b)}}", "비율 {{a/b:2}}",{a:45,b:0}]);
  expect(pair).toEqual({ok:false,error:"divide_by_zero"});
});

test("preview checks measurements inside text formulas without assigning a result unit to the text",()=>{
  const action=sample();
  const args=action.command.commands[0].arguments;
  args[2]={string:"none"};
  args[4]={string:"평균 {{mean(left,right):1}}"};
  args[5]={string:"차이 {{abs(left-right):1}}"};
  const result=previewSlot(action,dest,facts);
  expect(result).toMatchObject({ok:true,published:{title:"평균 23.8",body:"차이 0.5"}});
  expect(result).not.toMatchObject(withWarning("unit_mismatch"));
  const mixed=previewSlot(action,dest,[facts[0],{...facts[1],quantity:"humidity",unit:"%"}]);
  expect(mixed).toMatchObject({ok:true,warnings:expect.arrayContaining([
    {code:"quantity_mismatch",path:"arguments[4]"},
    {code:"unit_mismatch",path:"arguments[5]"}
  ])});
});

test("no implicit operand coercion, precision overflow, source collisions, or invalid roles",()=>{
  const run=(op:string,template:string,values:object)=>evaluateSlot("text","renderText",["varA","v",op,"label",template,values]);
  expect(run("none","{{v:1}}",{v:"1"})).toMatchObject({error:"not_number"});
  expect(run("none","{{v:4}}",{v:1})).toMatchObject({error:"bad_token"});
  expect(run("divide","{{result}}",{left:1,right:0})).toMatchObject({error:"divide_by_zero"});
  expect(run("add","{{result}}",{left:1,right:0,result:0})).toMatchObject({error:"result_collision"});
  expect(run("subtract","{{left}}",{left:1,right:0})).toMatchObject({error:"unused_result"});
  expect(run("add","{{result}}",{left:0,right:9})).toMatchObject({value:{textResult:"9"}});
  expect(evaluateSlot("calculator","renderText",[])).toMatchObject({error:"bad_role"});
});

test("same child can feed a different variable, not its own result or sequence",()=>{
  const target:SlotEvidence={...dest,role:"calculator",registration:{...dest.registration,role:"calculator"},capabilityId:ids.calculator};
  const run=(attribute:string,capability:string=ids.number,stale=false,key="current")=>{
    const operand={component:"main",capability,attribute};
    const action={command:{devices:[dest.deviceId],commands:[{component:"main",capability:ids.calculator,
      command:"formula",arguments:[...["varT","diff","x >= 5","차이","-"].map(string=>({string})),
        {map:{x:{device:{devices:[dest.deviceId],...operand,trigger:"Never"}}}}]}]}};
    return previewSlot(action,target,[{...operand,deviceId:dest.deviceId,value:4,type:"number",quantity:"humidityDelta",unit:"%p",stale,
      binding:{state:key,expectedKey:"current"}}]);
  };
  expect(run("varA")).toMatchObject({ok:true,published:0,address:slotAddress("calculator","varT")});
  expect(run("varT")).toMatchObject({error:"self_reference"});
  expect(run("varT",ids.sequence)).toMatchObject({error:"self_reference"});
  expect(run("varA",ids.number,true)).toMatchObject({error:"stale"});
  expect(run("varA",ids.number,false,"reassigned")).toMatchObject({error:"unverified_binding"});
  expect(run("varA",ids.number,false,"!divide_by_zero")).toMatchObject({error:"unverified_binding"});
  expect(run("varU")).toMatchObject({error:"bad_source"});
  expect(previewSlot(sample("varT"),dest,facts)).toMatchObject({ok:true,
    address:{result:{attribute:"varT",capability:ids.notice},sequence:{attribute:"varT",capability:ids.sequence}}});
});
test("binding checks count once per child and Rule, with unknown paths kept unresolved",()=>{
  const check=(path:string,id="calc")=>({device:{devices:[id],capability:ids.calculator,attribute:"bindings",path}});
  const inspect=(...actions:unknown[])=>inspectSlotReferences("calc","calculator",{},[{id:"guard",actions}],true);
  const ok=inspect(check("$.value.varC.state"),check("$.value.varC.status"),check("$.value.varC.key"),check("$.value.varA.key","other"));
  expect(ok.complete).toBe(true);
  expect(ok.slots[2].readers).toEqual(["guard"]);
  expect(ok.slots[0].readers).toEqual([]);
  for(const path of ["$.value.varC.error","$.value.var01.key","$.value.varC.status.more","$.value.*.key"])
    expect(inspect(check(path)).complete).toBe(false);
});
test("reserve before first write, track readers, withhold incomplete or occupied slots",()=>{
  const bindings={varB:{state:"old",kind:"text",label:"last",unit:"-"}};
  const reader=(attr:string,capability:string)=>({device:{devices:["text"],component:"main",capability,attribute:attr}});
  const rules=[{id:"writer",actions:[sample()]},{id:"use1",actions:[reader("varA",ids.content),reader("varA",ids.sequence)]},
    {id:"use2",actions:[reader("varA",ids.content)]}];
  const view=inspectSlotReferences("text","text",bindings,rules,true);
  expect(view.firstFree).toBe("varC");
  expect(inspectSlotReferences("text","text",bindings,[{id:"notice",actions:[reader("varB",ids.notice)]}],true).slots[1].releasable).toBe(false);
  expect(previewSlot(sample(),{...dest,references:view},facts)).toMatchObject({
    ok:true,warnings:expect.arrayContaining([expect.objectContaining({code:"multiple_writers"})])
  });
  const edit=previewSlot(sample(),{...dest,references:view},facts,{writerRuleId:"writer"});
  if(!edit.ok) throw Error(edit.error);
  expect(edit.warnings.some(w=>w.code==="multiple_writers")).toBe(false);
  expect(previewSlotRelease(view,"varA","rooms")).toMatchObject({ok:false});
  expect(previewSlotRelease(view,"varB","old")).toMatchObject({ok:true,command:"releaseSlot",arguments:["varB","old"]});
  expect(previewSlotRelease(view,"var02","old")).toMatchObject({ok:false});
  expect(inspectSlotReferences("text","text",bindings,[{id:"old",actions:[sample("var01")]}],true).complete).toBe(false);
  expect(previewSlotRelease(view,"varB","another")).toMatchObject({ok:false});
  expect(view.slots[0]).toMatchObject({writers:["writer"],readers:["use1","use2"],key:"rooms",shared:true,releasable:false});
  expect(view.slots[1]).toMatchObject({key:"old",releasable:true});
  expect(inspectSlotReferences("text","text",bindings,rules).slots[1].releasable).toBe(false);
  expect(inspectSlotReferences("text","text",bindings,[{id:"dynamic",actions:[sample("other")]}],true).firstFree).toBeUndefined();
  expect(inspectSlotReferences("text","text",bindings,[{id:"read",actions:[reader("varB",ids.sequence)]}],true).slots[1].releasable).toBe(false);
});
test("a public error state stays occupied without guessing the key from a writer",()=>{
  const failed={state:"!bad_formula",label:"Value",kind:"integer",unit:"-"};
  const action=write("int(x)",{x:{integer:65}});
  for(const rules of [[],[{id:"writer",actions:[action]}]]) {
    const refs=inspectSlotReferences("calc","calculator",{varA:failed},rules,true);
    expect(refs.firstFree).toBe("varB");
    expect(refs.slots[0]).toMatchObject({key:undefined,available:false,releasable:false});
    expect(previewSlotRelease(refs,"varA","level")).toMatchObject({ok:false});
    expect(previewSlot(action,{...calc,references:refs},[])).toMatchObject({error:"conflict"});
  }
  expect(previewSlot(action,{...calc,slots:{varA:failed}},[])).toMatchObject({error:"conflict"});
  const lan={varA:{key:"level",status:"bad_formula",kind:"integer",unit:"-"}};
  const refs=inspectSlotReferences("calc","calculator",lan,[],true);
  expect(previewSlotRelease(refs,"varA","level")).toMatchObject({ok:true});
  const mismatched=inspectSlotReferences("calc","calculator",lan,[{id:"different",actions:[
    write("int(x)",{x:{integer:65}},"-","other")]}],true);
  expect(mismatched.slots[0]).toMatchObject({keyConflict:true,conflict:true});
});
test("other writers warn, while different keys, kinds or units still conflict",()=>{
  const one=write("int(x)",{x:{integer:65}});
  const two=write("int(y+5)",{y:{integer:5}});
  const inspect=(second:unknown)=>inspectSlotReferences("calc","calculator",{},[
    {id:"one",actions:[one,one]},{id:"two",actions:[second]}],true);
  const refs=inspect(two);
  expect(refs.slots[0]).toMatchObject({conflict:false,multipleWriters:true,writers:["one","two"]});
  expect(previewSlot(two,{...calc,references:refs},[],{writerRuleId:"two"})).toMatchObject({
    ok:true,warnings:[{code:"multiple_writers",path:"arguments[0]"}]
  });
  for(const [expr,unit,key] of [["int(x)","W","level"],["x","-","level"],["int(x)","-","other"]]) {
    const bad=write(expr,{x:{integer:10}},unit,key);
    const conflicts=inspect(bad);
    expect(conflicts.slots[0]).toMatchObject({conflict:true,keyConflict:key!=="level"});
    expect(previewSlot(bad,{...calc,references:refs},[])).toMatchObject({error:"conflict"});
    expect(previewSlot(one,{...calc,references:conflicts},[])).toMatchObject({error:"conflict"});
  }
});
