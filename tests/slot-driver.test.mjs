import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {test,expect} from "vitest";
import {parse} from "yaml";
import {lua,sources,dashboardAssets,childViews,packageKey} from "../scripts/sources.mjs";
import {capabilities,build,profiles,presentations,guideText} from "../capabilities/model.mjs";
import {translations,webText,errors} from "../capabilities/i18n.mjs";
import {previewSlot} from "../lib/slots.ts";

test("shared and role-specific guide fields have one owner and stay out of the app",()=>{
  const {ids}=build;
  expect(ids.guide).toBe("strc.ruleGuideForAi");
  const fields={
    guide:["overview","childDevices","slotLifecycle","savedValues","howItWorks","triggers"],
    calculator:["numberOutput","ruleArguments","bindingCheck","numberToCommand","numberToText"],
    text:["textOutput","templateSyntax","ruleFlow","reuseText"]
  };
  for(const [role,keys] of Object.entries(fields)){
    expect(Object.keys(guideText[role])).toEqual(keys);
    const live=role==="guide"?[]:["protocolVersion","variableKey","status","displayStatus","usage","bindings"];
    expect(Object.keys(capabilities[role].attributes)).toEqual([...live,...keys]);
    for(const key of keys){
      expect(capabilities[role].attributes[key].schema.properties.value.type).toBe("string");
      expect(capabilities[role].attributes[key].setter).toBeUndefined();
      expect(JSON.stringify(presentations[role])).not.toContain(key);
    }
  }
  const keys=Object.values(fields).flat();
  expect(new Set(keys).size).toBe(keys.length);
  expect(capabilities.guide.commands).toEqual({});
  expect(presentations.guide.detailView).toEqual([]);
  expect(guideText.guide.slotLifecycle).toContain("bindings {}");
  expect(guideText.guide.slotLifecycle).toContain("first valid write");
  expect(guideText.guide.triggers).toContain('completion');
  expect(guideText.guide.savedValues).toContain('$.value.varA.state');
  expect(JSON.stringify(guideText)).not.toMatch(/\.var[A-T]\.(key|status)|setVisible|keep the same template/i);
  expect(guideText.calculator.numberOutput).toContain("x - 0.5");
  expect(guideText.calculator.numberOutput).toContain("2+ numeric");
  expect(guideText.calculator.numberOutput).toContain("int(clamp(mean(a,b,c),0,100))");
  expect(guideText.text.templateSyntax).toContain("Only left and right");
  const ops=["mean","add","subtract","multiply","divide","min","max"];
  for (const role of ["calculator","text"]) {
    const guide=role==="calculator"?guideText.calculator.numberOutput:guideText.text.textOutput;
    for (const name of ops) expect(guide).toContain(name);
    for (const command of Object.values(capabilities[role].commands)) {
      const operation=command.arguments.find(a=>a.name==="operation");
      if (operation) expect(operation.schema.enum).toEqual(role==="text"?["none",...ops]:ops);
    }
  }
  expect(guideText.guide.savedValues).toContain('even for an empty slot');
  expect(guideText.guide.howItWorks).toContain('previous value');
  expect(guideText.calculator.numberOutput).toContain('expression "x"');
  expect(JSON.stringify(guideText)).not.toMatch(/영화 모드|환풍기|전기차|switchLevel|relativeHumidityMeasurement|battery|chargingState|button|held/i);
});

test("1.1 syntax samples agree with the guide, slot definitions and actual preview", async()=>{
  const doc=await readFile(new URL("../docs/usage.md",import.meta.url),"utf8");
  const examples=doc.split("#### 활용 예시")[1].split("#### 값 읽기와 관리")[0];
  const [sum,stock,flow,message,format,either,volume,guard,reuse]=[...examples.matchAll(/```json\s+([\s\S]*?)```/g)].map(m=>JSON.parse(m[1]));
  expect(sum).toEqual(JSON.parse(guideText.calculator.ruleArguments));
  expect(flow).toEqual(JSON.parse(guideText.text.ruleFlow));
  expect(format).toEqual(JSON.parse(guideText.calculator.numberToText));
  expect(volume).toEqual(JSON.parse(guideText.calculator.numberToCommand));
  expect(guard).toEqual(JSON.parse(guideText.calculator.bindingCheck));
  expect(reuse).toEqual(JSON.parse(guideText.text.reuseText));
  const {ids}=build;
  const facts=[["<meterA>",38],["<meterB>",7],["<meterC>",5]].map(([deviceId,value])=>({
    deviceId,component:"main",capability:"powerMeter",attribute:"power",type:"number",quantity:"power",unit:"W",value
  }));
  function check(role,command,args,inputs=[]) {
    const deviceId=role==="calculator"?"<calculator>":"<text>";
    const registration={bridgeId:"parent",childId:deviceId,role,key:"child"};
    const action={command:{devices:[deviceId],commands:[{component:"main",capability:ids[role],command,arguments:args}]}};
    return previewSlot(action,{deviceId,role,registration,parentDeviceId:"parent",variableKey:"child",
      protocolVersion:"1.1",capabilityId:ids[role],capabilityVersion:1,slots:{[args[0].string]:null}},inputs);
  }
  const total=check("calculator","compute",sum,facts);
  expect(total).toMatchObject({ok:true,published:50,address:{result:{attribute:"varA"}}});
  expect(either.or.map(t=>t.changes.operand.device)).toEqual(Object.values(sum.at(-1).map).map(v=>({...v.device,trigger:"Always"})));
  expect(new Set(either.or.map(t=>t.changes.id)).size).toBe(3);
  const copy=[...["varC","reading","x","측정값","W"].map(string=>({string})),{map:{x:sum.at(-1).map.pc}}];
  expect(check("calculator","formula",copy,facts)).toMatchObject({ok:true,published:38,address:{result:{attribute:"varC"}}});
  const stockResult=check("calculator","formula",stock);
  expect(stockResult).toMatchObject({ok:true,published:29,address:{result:{attribute:"varB"}}});
  expect(guideText.calculator.numberOutput).toContain(`"${stock[2].string}" returns ${stockResult.published}`);
  for(const [name,input] of Object.entries(stock.at(-1).map)){
    expect(guideText.calculator.numberOutput).toContain(`${name}=${input.integer}`);
  }
  expect(flow).toHaveLength(2);
  expect(flow[0].name).not.toBe(flow[1].name);
  const [start,done]=flow.map(rule=>{
    expect(rule.actions).toHaveLength(1);
    return rule.actions[0].if;
  });
  expect(start.changes.equals).toMatchObject({left:{device:{capability:"switch",attribute:"switch",trigger:"Always"}},right:{string:"off"}});
  expect(start.changes.id).not.toBe(done.changes.id);
  const write=start.then[0].command;
  const cmd=write.commands[0];
  expect(cmd).toMatchObject({component:"main",capability:ids.text,command:"renderText"});
  const rendered=check("text",cmd.command,cmd.arguments,[{...facts[0],value:12.34}]);
  expect(rendered).toMatchObject({ok:true,published:"전력 12.3 W"});
  function consumer(branch,source,address,receiver,capability,command) {
    expect(branch.changes.id).toBeTruthy();
    expect(branch.changes.operand.device).toEqual({devices:[source],...address.sequence,trigger:"Always"});
    const target=branch.then[0].command;
    expect(target.devices).toEqual([receiver]);
    expect(target.commands).toMatchObject([{component:"main",capability,command}]);
    const args=target.commands[0].arguments;
    const input=command==="renderText"?args.at(-1).map.w:args[0];
    expect(input).toEqual({device:{devices:[source],...address.result,trigger:"Never"}});
    if(command!=="renderText") expect(args).toHaveLength(1);
    return args;
  }
  expect(write.devices).toEqual(["<text>"]);
  consumer(done,"<text>",rendered.address,"<speaker>","speechSynthesis","speak");
  const formatArgs=consumer(format.actions[0].if,"<calculator>",total.address,"<text>",ids.text,"renderText");
  const input={deviceId:"<calculator>",...total.address.result,type:"number",quantity:"power",unit:"W",
    value:total.published,binding:{state:total.binding.state,expectedKey:total.binding.state}};
  const caption=check("text","renderText",formatArgs,[input]);
  expect(caption).toMatchObject({ok:true,published:"합계 50 W"});
  expect(check("text","renderText",formatArgs,[{...input,stale:true}])).toMatchObject({error:"stale"});
  function expectBinding(condition,child,capability,writer){
    const attribute=writer.address.result.attribute;
    expect(condition).toEqual({left:{device:{devices:[child],component:"main",capability,attribute:"bindings",trigger:"Never",
      path:`$.value.${attribute}.state`}},right:{string:writer.binding.state}});
  }
  expect(Object.keys(guard)).toEqual(["equals"]);
  expectBinding(guard.equals,"<calculator>",ids.calculator,total);
  const request=reuse.actions[0].if;
  expect(request.changes.equals).toMatchObject({left:{device:{devices:["<request>"],trigger:"Always"}},right:{string:"on"}});
  const gate=request.then[0].if;
  expectBinding(gate.equals,"<text>",ids.text,caption);
  expect(gate.and).toBeUndefined();
  expect(gate.else).toBeUndefined();
  expect(gate.then).toEqual([{command:{devices:["<speaker>"],commands:[{
    component:"main",capability:"speechSynthesis",command:"speak",
    arguments:[{device:{devices:["<text>"],...caption.address.result,trigger:"Never"}}]
  }]}}]);
  const level=check("calculator","formula",[...["varG","level","int(x)","목표","-"].map(string=>({string})),{map:{x:{integer:25}}}]);
  expect(level).toMatchObject({ok:true,published:25});
  consumer(volume.actions[0].if,"<calculator>",level.address,"<speaker>","audioVolume","setVolume");
  expect(check("text","renderMessage",message)).toMatchObject({ok:true,address:{result:{capability:ids.notice,attribute:"varE"}},published:{title:"필터 점검",body:"교체까지 137일"}});
});

test("the dashboard has a self-contained static shell and no external fonts, polling or HTML data sinks",async()=>{
  const page=await dashboardAssets();
  for (const title of webText.dashboard) expect(page.html).toContain(title);
  const digest=s=>createHash("sha256").update(s).digest("base64");
  expect(page.etag).toBe('"'+digest(page.html)+'"');
  for (const tag of ["script","style"]) {
    expect(digest(page.html.split("<"+tag+">")[1].split("</"+tag+">")[0])).toBe(page[tag]);
  }
  expect(page.html).toContain(Object.values(build.layout).join(" "));
  expect(page.html).toContain("system-ui");
  expect(page.html.match(/https?:[^"\s]+/g)).toEqual(["https://account.smartthings.com/tokens","https://api.smartthings.com"]);
  expect(page.html).not.toMatch(/@font-face|@import|woff|pretendard|setInterval|innerHTML|localStorage|sessionStorage|@@[A-Z]+@@/i);
});

test("the 1.1 artifact boots with its actual profiles and handlers and isolates fixed results and counters", async()=>{
  const [files,adapter]=await Promise.all([sources(),readFile(new URL("slot-driver.lua",import.meta.url),"utf8")]);
  expect(parse(files.get("config.yml").toString())).toMatchObject({
    name:"Rules Kit",packageKey,vendorSupportInformation:"WoongTs"
  });
  expect(files.has("src/mailbox.lua")).toBe(false);
  expect(files.get("config.yml").toString()).not.toContain("@@PACKAGE_KEY@@");
  expect(build.networkId).toMatch(/^[\w.-]+$/);
  const pinned=Object.keys(childViews).length>0;
  if(pinned) expect(Object.keys(childViews).sort()).toEqual(["strc-calculator","strc-composer"]);
  const code=[];
  const fields={},args={};
  for(const [role,capability] of Object.entries(capabilities)) {
    const slug=capability.name[0].toLowerCase()+capability.name.slice(1).replaceAll(" ","");
    expect(build.ids[role]).toBe("strc."+slug.replace(/AI$/,"Ai"));
    fields[role]=Object.keys(capability.attributes);
    for(const row of presentations[role].detailView) {
      if(row.pushButton) expect(capability.commands).toHaveProperty(row.pushButton.command);
      if(row.state) expect(fields[role]).toContain(row.state.label.slice(2).split(".")[0]);
    }
    if (build.roles[role]) for(const [command,definition] of Object.entries(capability.commands)) {
      args[command]=definition.arguments.map(a=>a.name);
    }
  }
  const yml={};
  for(const [path,buf] of files) {
    if (path.startsWith("profiles/")) {
      const profile=parse(buf.toString());
      if(!pinned || profile.name==="strc-slot-bridge") expect(profile.metadata).toBeUndefined();
      else {
        const vid=childViews[profile.name],mnmn="SmartThingsCommunity";
        expect(vid).toMatch(/^[a-f0-9-]{36}$/);
        expect(profile.metadata).toEqual({vid,mnmn,presentationId:vid,manufacturerName:mnmn});
      }
      yml[profile.name]=profile.components;
    }
    if(path.startsWith("src/")) {
      const mod=path.slice(4,-4);
      code.push((mod==="init"?"function boot()":"package.preload."+mod+" = function()")+"\n"+buf.toString()+"\nend");
    }
  }
  expect(yml).toEqual(profiles);
  code.push("schema="+lua(fields),"command_args="+lua(args),"profiles="+lua(yml),"expected_guide="+lua(guideText),adapter);
  const r=spawnSync(process.platform==="win32"?"lua53.exe":"lua",["-E","-"],{
    input:code.join("\n"), encoding:"utf8",timeout:5000});
  if(r.error) throw r.error;
  expect(r.status,r.stderr).toBe(0);
  expect(r.stdout).toContain("PASS: offline boot");
});

test("Korean and English resolve every visible card label and state without changing Rule values",()=>{
  const expected={
    bridge:[webText.status,["계산기 추가","Add calculator"],["문구 생성기 추가","Add text composer"],["목록 새로고침","Refresh list"]],
    address:[webText.dashboard],overview:[["기기 구성","Device overview"]],
    calculator:[webText.usage,webText.status],text:[webText.usage,webText.status]
  };
  for(const [role,rows] of Object.entries(expected)) {
    const cards=presentations[role].detailView;
    expect(translations[role].map(t=>t.tag)).toEqual(["ko","en"]);
    for(const [index,file] of translations[role].entries()){
      function resolve(path){
        expect(path).toMatch(/^\{\{i18n\..+\.label\}\}$/);
        const label=path.slice(7,-2).split(".").reduce((v,key)=>v?.[key],file);
        expect(label,path).toBeTruthy();
        if(file.tag==="en") expect(label).not.toMatch(/[가-힣]/);
        return label;
      }
      expect(cards.map(c=>resolve(c.label))).toEqual(rows.map(row=>row[index]));
      for(const row of cards) for(const option of row.state?.alternatives??[]) {
        const label=resolve(option.value);
        if(option.key==="ready"||option.key==="준비됨") expect(label).toBe(webText.ready[index]);
        const code=option.key.split(" · ").at(-1);
        if(errors[code]) expect(label).toBe(errors[code][index]);
      }
    }
  }
  expect(presentations.bridge.detailView.filter(r=>r.pushButton).map(r=>r.pushButton.command)).toEqual(["addCalculator","addText","refreshChildren"]);
  expect(Object.keys(capabilities.bridge.attributes)).toEqual(expect.arrayContaining(["children","summary"]));
  expect(capabilities.bridge.attributes).not.toHaveProperty("variables");
  for(const [name,command] of Object.entries(capabilities.bridge.commands)) expect(command.name).toBe(name);
  expect(capabilities.bridge.attributes.children.schema.properties.value.description).toContain(build.ids.guide);
  expect(capabilities.overview.commands).toEqual({});
  expect(presentations.overview.detailView[0].state.label).toBe("{{summary.value}}");
  expect(presentations.overview.dashboard.states).toEqual([{label:"{{summary.value}}"}]);
  expect(presentations.bridge.dashboard.states).toEqual([]);
  for(const role of ["calculator","text"]) {
    const rows=presentations[role].detailView;
    expect(rows[1].state.label).toBe("{{status.value}}");
    for(const slot of Object.keys(build.layout)) expect(rows[1].state.alternatives.some(a=>a.key===slot+" · not_number")).toBe(true);
    expect(capabilities[role].attributes.status).toBeDefined();
    expect(capabilities[role].attributes.displayStatus).toEqual(capabilities[role].attributes.status);
  }
  for(const role of ["bridge","calculator","text"]) {
    expect(JSON.stringify(presentations[role])).not.toContain("protocolVersion");
    expect(capabilities[role].attributes.protocolVersion).toBeDefined();
  }
});

test("parent and child profiles match the 20 fixed slots",()=>{
  const {ids}=build;
  expect(profiles["strc-slot-bridge"][0].capabilities.map(c=>c.id)).toEqual([ids.overview,ids.address,ids.bridge,ids.guide]);
  expect(capabilities.address.commands).toEqual({});
  expect(presentations.address.detailView[0].state.label).toBe("{{url.value}}");
  const fields=Array.from({length:20},(_,i)=>"var"+String.fromCharCode(65+i));
  expect(Object.values(build.layout)).toEqual(fields);
  expect(Object.keys(build.layout)).toEqual(fields);
  expect(JSON.stringify(guideText)).not.toMatch(/var\d/);
  expect(build.varCount).toBe(20);
  for(const id of Object.values(ids)) expect(id).toMatch(/^strc\./);
  for(const role of ["number","integer","bool","content","notice","sequence"]) {
    expect(Object.keys(capabilities[role].attributes)).toEqual(fields);
    expect(presentations[role].detailView).toEqual([]);
  }
  for(const role of ["calculator","text"]) {
    const commands=capabilities[role].commands;
    expect(commands).not.toHaveProperty("ack");
    expect(commands).not.toHaveProperty("setVisible");
    expect(Object.keys(commands)).toEqual([...build.roles[role],"releaseSlot"]);
    const entries=capabilities[role].attributes.bindings.schema.properties.value.properties;
    expect(Object.keys(entries)).toEqual(fields);
    for(const entry of Object.values(entries)){
      expect(Object.keys(entry.properties)).toEqual(["state","label","unit","kind"]);
      expect(entry.required).toEqual(Object.keys(entry.properties));
      expect(entry.additionalProperties).toBe(false);
    }
    for(const {arguments:args} of Object.values(commands)) expect(args[0].schema.enum).toEqual(fields);
  }
  for(const [name,expected] of [["strc-calculator",[ids.calculator,ids.number,ids.integer,ids.bool,ids.sequence]],["strc-composer",[ids.text,ids.content,ids.notice,ids.sequence]]]) {
    const [main]=profiles[name];
    expect(main.id).toBe("main");
    expect(main.capabilities.map(c=>c.id)).toEqual(expected);
  }
});
