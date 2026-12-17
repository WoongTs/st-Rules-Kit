// Serve the packaged dashboard locally and intercept SmartThings requests with fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {createServer} from "node:http";
import {dashboardAssets} from "../scripts/sources.mjs";
const now=1700000000;
const row={key:"power",label:"Desk power",kind:"number",unit:"W",status:"ready",value:145,updated:now-300,revision:7};
const children=[
  {id:"101-1",key:"calculator1",role:"calculator",label:"RK Calc 1",status:"ready",rows:{
    varA:{...row,kind:"integer"},
    varB:{...row,key:"pump",kind:"bool",label:"Pump running",unit:"-",value:false,updated:now},
    varC:{...row,key:"rate",label:"Flow rate",status:"divide_by_zero",updated:null,value:null}
  }},
  {id:"101-2",key:"text1",role:"text",label:"RK Text 1",status:"ready",rows:{
    varA:{...row,key:"arrival",label:"Welcome",kind:"message",unit:"-",value:{title:"Home",body:"어서 오세요"}}
  }}
];

test("the packaged dashboard uses each browser's language and preserves user content",async t=>{
  const assets=await dashboardAssets();
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  t.after(()=>browser.close());
  for(const [languages,lang] of [[["en-GB","ko"],"en"],[["fr","ko-KR","en"],"ko"],[["fr-FR"],"en"]]){
    await t.test(languages.join(", "),async()=>{
      const ko=lang==="ko",errors=[];
      const page=await browser.newPage({viewport:{width:360,height:820}});
      page.setDefaultTimeout(3500);
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(langs=>Object.defineProperty(navigator,"languages",{get:()=>langs}),languages);
      let fail=false;
      await page.route("**/*",route=>{
        switch(route.request().url()){
          case "http://rules-kit.invalid/":return route.fulfill({contentType:"text/html; charset=utf-8",body:assets.html,
            headers:{"Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; connect-src 'self' https://api.smartthings.com; img-src data:; script-src 'sha256-"+assets.script+"'; style-src 'sha256-"+assets.style+"'"}});
          case "http://rules-kit.invalid/api/state":return route.fulfill(fail?{status:503}:{json:{now,children}});
          default:errors.push("Unexpected request");return route.abort();
        }
      });
      await page.goto("http://rules-kit.invalid/");
      const text=selector=>page.locator(selector).first().textContent();
      await page.waitForSelector(".slot");
      assert.equal(await page.locator("html").getAttribute("lang"),lang);
      assert.equal(await text("h1"),ko?"변수 현황판":"Variable dashboard");
      assert.equal(await text(".age"),ko?"5분 전":"5m ago");
      assert.equal(await text(".warn"),ko?"0으로 나눌 수 없음":"Cannot divide by zero");
      assert.equal(await text(".text .body"),"어서 오세요");
      await page.locator(".calculator summary").first().click();
      await page.waitForSelector("dl");
      assert.equal(await text("dt"),ko?"자녀 기기":"Child device");
      assert.match(await text(".calculator dl"),/strc\.integers\.varA/);
      assert.doesNotMatch(await text(".calculator dl"),/부모 요약|Parent summary/);
      const flag=page.locator(".calculator .slot").nth(1);
      assert.equal(await flag.locator(".result").textContent(),ko?"거짓":"False");
      await flag.locator("summary").click();
      await flag.locator("dl").waitFor();
      assert.match(await flag.locator("dl").textContent(),/strc\.booleans\.varB/);
      await page.locator(".calculator .used").click();
      assert.match(await text(".free p"),ko?/미배정 슬롯 17개/:/Unassigned slots \(17\)/);
      for(const width of [320,360,390,710,1024]){
        await page.setViewportSize({width,height:820});
        const overflow=await page.evaluate(()=>[...document.querySelectorAll("html,.bar,h1,nav,nav button,.age,dl")]
          .filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+1).map(n=>n.tagName+"."+n.className));
        assert.deepEqual(overflow,[],lang+" at "+width);
        if(process.env.RK_SHOTS && width===360)
          await page.screenshot({path:process.env.RK_SHOTS+"/"+lang+".png",fullPage:true});
      }
      await page.click('[data-filter="issue"]');
      assert.equal(await page.locator(".slot:visible").count(),1);
      await page.getByRole("button",{name:ko?"검색":"Search",exact:true}).click();
      await page.fill("#query input","absent");
      assert.equal(await text("#empty"),ko?"검색 결과가 없습니다.":"No matching variables.");
      fail=true;
      await page.click("#refresh");
      await page.waitForSelector("#error");
      assert.match(await text("#error"),ko?/새로고침 실패/:/Refresh failed/);
      assert.deepEqual(errors,[]);
      await page.close();
    });
  }
});

test("the packaged page isolates optional cloud reads from confirmed local releases",async t=>{
  const assets=await dashboardAssets();
  const data=structuredClone(children),problems=[],posts=[],dialogs=[];
  let conflict=false,unreadable=false,accept=false,mode="ok",reads=0;
  // Let the browser itself generate the actual Origin and Content-Length.
  const server=createServer((req,res)=>{
    if(req.headers.authorization) problems.push("credential on LAN");
    if(req.url==="/") {
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"no-referrer",
        "Content-Security-Policy":"default-src 'none'; connect-src 'self' https://api.smartthings.com; form-action 'none'; img-src data:; script-src 'sha256-"+assets.script+"'; style-src 'sha256-"+assets.style+"'"});
      return res.end(assets.html);
    }
    if(req.url==="/api/state"&&req.method==="GET") {
      res.writeHead(unreadable?503:200,{"Content-Type":"application/json"});
      return res.end(JSON.stringify({now,children:data}));
    }
    if(req.url==="/api/release"&&req.method==="POST") {
      const arg=req.headers["x-rules-kit-release"];
      posts.push(arg);
      if(req.headers.origin!==origin||req.headers["content-length"]!=="0"||
          req.headers["sec-fetch-site"]!=="same-origin") problems.push("wrong release headers");
      if(conflict) {res.writeHead(409);return res.end()}
      const [id,attr]=arg.split(" ");
      delete data.find(d=>d.id===id).rows[attr];
      return res.end('{"released":true}');
    }
    problems.push("unexpected LAN request");
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const origin="http://127.0.0.1:"+server.address().port;
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({locale:"ko-KR",viewport:{width:360,height:860}});
  page.setDefaultTimeout(5000);
  page.on("pageerror",()=>problems.push("script error"));
  page.on("dialog",async dialog=>{
    dialogs.push(dialog.message());
    if(accept) await dialog.accept();else await dialog.dismiss();
  });
  const id=n=>String(n).padStart(32,"0");
  const device=(n,caps,parent,key)=>({deviceId:id(n),locationId:id(9),parentDeviceId:parent?id(parent):undefined,
    edgeChild:{parentAssignedChildKey:key},components:[{id:"main",capabilities:caps.map(c=>({id:"strc."+c}))}]});
  const parent=n=>device(n,["bridge","address"]);
  const calc=(n,p)=>device(n,["calculator"],p,"calculator1");
  const write=(n,key="power",watts=145,unit="W")=>({command:{devices:[id(n)],commands:[{capability:"strc.calculator",command:"formula",
    arguments:[{string:"varA"},{string:key},{string:"int(x)"},{string:"Desk power"},{string:unit},{map:{x:{integer:watts}}}]}]}});
  const read=(n,capability,attribute,path)=>({device:{devices:[id(n)],capability:"strc."+capability,attribute,path}});
  const api="https://api.smartthings.com";
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin) return route.continue();
    if(url.origin!==api||!url.pathname.startsWith("/v1/")) {
      problems.push("unexpected destination");return route.abort();
    }
    const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization"};
    if(req.method()==="OPTIONS") return route.fulfill({headers,status:204});
    reads++;
    if(req.method()!=="GET"||!req.headers().authorization||req.headers().referer||req.headers().cookie||
       req.url().includes("fake-only")) problems.push("unexpected cloud request");
    const send=json=>route.fulfill({headers,json});
    const {pathname:path,searchParams:q}=url;
    if(mode==="denied") return route.fulfill({headers,status:401});
    if(path==="/v1/devices") {
      if(q.get("capabilitiesMode")!=="or"||q.getAll("capability").length!==3) problems.push("missing filter");
      return q.has("page")?send({items:[calc(4,1),device(5,["composer"],1,"text1")]}):
        send({items:[parent(1),parent(2),calc(3,2)],_links:{next:{href:"/devices?page=1"}}});
    }
    if(path==="/v1/devices/"+id(1)+"/components/main/capabilities/strc.address/status") return send({url:{value:origin}});
    if(path==="/v1/devices/"+id(2)+"/components/main/capabilities/strc.address/status")
      return send({url:{value:mode==="duplicate"?origin:"http://other.invalid"}});
    if(q.get("locationId")!==id(9)) problems.push("wrong location");
    if(path==="/v1/rules"&&!q.has("offset")) return send({items:[
      {id:id(10),name:"<b>전력 저장</b>",actions:[write(4)]},
      {id:id(11),name:"다른 허브",actions:[write(3)]}],
      _links:{next:{href:mode==="badNext"?"https://untrusted.invalid/rules?offset=2":api+"/v1/rules?offset=2"}}});
    if(path==="/v1/rules") return send({items:[{id:id(12),status:"Disabled"},
      {id:id(13),name:"예약 확인",actions:[read(4,"sequences","varT")]},
      {id:id(14),name:"전력 초기화",actions:[write(4,mode==="wrongKey"?"other":"power",0,mode==="wrongUnit"?"kW":"W")]}]});
    if(path==="/v1/rules/"+id(12)) return send({id:id(12),name:"전력 알림",actions:[
      read(4,"calculator","bindings","$.value.varA.state"),
      read(4,"calculator","bindings","$.value.varB.key"),
      read(4,"calculator","bindings","$.value.varC.status"),
      read(5,"notices","varA")]});
    problems.push("bad request path");return route.abort();
  });
  await page.goto(origin);
  const first=page.locator(".calculator .slot").first(),btn=first.locator(".release");
  const status=()=>page.locator("#ruleStatus").textContent();
  await first.locator("summary").click();
  await btn.click();
  assert.equal(reads,0);
  assert.equal(posts.length,0);
  assert.match(dialogs[0],/연결 Rule 미확인/);
  const lookup=async next=>{
    mode=next;
    if(!await page.isVisible("#pat")) await page.click("#rules");
    assert.equal(await page.getAttribute("#pat","type"),"password");
    assert.equal(await page.getAttribute("#rulesPanel a","href"),"https://account.smartthings.com/tokens");
    assert.equal(await page.textContent("#permissions"),"읽기 권한 · 장치, Rules");
    await page.fill("#pat","fake-only");
    await page.click("#lookup");
    await page.waitForFunction(()=>!document.querySelector("#refresh").disabled);
    assert.equal(await page.inputValue("#pat"),"");
  };
  await lookup("denied");
  assert.match(await status(),/권한/);
  await lookup("duplicate");
  assert.match(await status(),/허브 주소/);
  await lookup("badNext");
  assert.match(await status(),/일부만 확인/);
  assert.doesNotMatch(await first.textContent(),/참조 없음/);
  await lookup("wrongKey");
  await first.locator("dl").waitFor();
  assert.match(await first.textContent(),/확인 필요변수 키 충돌/);
  assert.equal(await page.locator('.calculator .slot.issue').count(),2);
  assert.equal(await page.textContent('[data-filter="issue"] b'),"2");
  await lookup("wrongUnit");
  await first.locator("dl").waitFor();
  assert.match(await first.textContent(),/확인 필요결과 형식 또는 단위 불일치/);
  assert.doesNotMatch(await first.textContent(),/변수 키 충돌/);
  await lookup("ok");
  assert.match(await status(),/Rule 5개/);
  await first.locator("dl").waitFor();
  assert.match(await first.textContent(),/갱신 Rule 2개<b>전력 저장<\/b>, 전력 초기화읽는 Rule전력 알림 \(사용 안 함\)/);
  assert.doesNotMatch(await first.textContent(),/확인 필요|충돌|불일치/);
  assert.equal(await page.locator('.calculator .slot.issue').count(),1);
  assert.equal(await page.textContent('[data-filter="issue"] b'),"1");
  assert.equal(await first.locator("dd b").count(),0);
  assert.doesNotMatch(await page.textContent("body"),/다른 허브/);
  for(const index of [1,2]) {
    const legacy=page.locator(".calculator .slot").nth(index);
    await legacy.locator("summary").click();
    await legacy.locator("dl").waitFor();
    assert.match(await legacy.locator("dl").textContent(),/읽는 Rule전력 알림/);
    await legacy.locator("summary").click();
  }
  await page.locator(".text summary").click();
  await page.locator(".text dl").waitFor();
  assert.match(await page.textContent(".text dl"),/읽는 Rule전력 알림/);
  assert.doesNotMatch(await page.textContent(".text dl"),/전력 저장/);
  await page.click(".calculator .used");
  assert.match(await page.textContent(".calculator .free"),/varT · 읽는 Rule · 예약 확인/);
  await page.click("#rules");
  for(const width of [320,360,710,1024]){
    await page.setViewportSize({width,height:860});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(process.env.RK_SHOTS&&width===360)
      await page.screenshot({path:process.env.RK_SHOTS+"/linked.png",fullPage:true});
  }
  await page.fill("#pat","fake-only");
  await page.click("#rules");
  assert.equal(await page.inputValue("#pat"),"");
  await btn.click();
  assert.match(dialogs.at(-1),/RK Calc 1 · varA · Desk power \(power\)\n145 W[\s\S]*갱신 Rule 2개 · <b>전력 저장<\/b>, 전력 초기화[\s\S]*전력 알림/);
  assert.doesNotMatch(dialogs.at(-1),/확인 필요|충돌|불일치/);
  assert.equal(posts.length,0);
  accept=true;
  await btn.click();
  await page.waitForSelector("#operation");
  assert.match(await page.textContent("#operation"),/반납 완료/);
  assert.equal(dialogs.length,3);
  assert.deepEqual(posts,["101-1 varA power 7"]);
  assert.doesNotMatch(await page.textContent("body"),/전력 저장/);
  conflict=true;
  const textButton=page.locator(".text .release");
  await textButton.click();
  await page.waitForSelector("#operation.problem");
  assert.match(await page.textContent("#operation"),/반납하지 않았습니다/);
  assert.match(dialogs.at(-1),/Home · 어서 오세요/);
  conflict=false;
  unreadable=true;
  await textButton.click();
  await page.waitForSelector("#error");
  assert.match(await page.textContent("#operation"),/반납 결과를 확인할 수 없습니다/);
  assert.equal(await textButton.isDisabled(),true);
  assert.equal(posts.length,3);
  assert.deepEqual(problems,[]);
});
