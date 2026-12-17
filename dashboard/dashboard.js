"use strict";
import {lookupRules} from "./dashboard-rules.mjs";
const one=(selector,root=document)=>root.querySelector(selector);
const copy=id=>one(id).content.firstElementChild.cloneNode(true);
const main=one("main"), slots=main.dataset.slots.split(" ");
const input=one("#query input"), search=one("#search"), refresh=one("#refresh");
const panel=one("#rulesPanel"), toggle=one("#rules"), lookup=one("#lookup"), pat=one("#pat");
let state,links,activeLookup;
const tabs=[...document.querySelectorAll("nav button")];
const strings="@@I18N@@";
const locale=(navigator.languages?.length?navigator.languages:[navigator.language])
  .find(tag=>/^(ko|en)(-|$)/i.test(tag))||"en";
const ko=/^ko/i.test(locale);
const localize=table=>Object.fromEntries(Object.entries(table).map(([key,pair])=>[key,pair[ko?0:1]]));
const t=localize(strings.webText),names=localize(strings.types),errors=localize(strings.errors);
document.documentElement.lang=ko?"ko":"en";
document.title=t.dashboard+" · Rules Kit";
one("h1").textContent=t.dashboard;
one(".bar time").title=t.updated;
search.setAttribute("aria-label",t.search);
refresh.setAttribute("aria-label",t.refresh);
toggle.setAttribute("aria-label",t.related);
one("strong",panel).textContent=t.related;
one("a",panel).textContent=t.issuePat;
one("#permissions").textContent=t.permissions;
one("#trust").textContent=t.trust;
pat.setAttribute("aria-label",pat.placeholder);
lookup.textContent=t.lookup;
input.setAttribute("aria-label",t.searchVariables);
input.placeholder=t.placeholder;
one("nav").setAttribute("aria-label",t.filters);
for (const tab of tabs) one("span",tab).textContent=t[tab.dataset.filter];
one("#empty").textContent=t.loading;
const reason=code=>errors[code]||errors.failed;
const clock=new Intl.DateTimeFormat(locale,{hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const timestamp=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"medium"});
const date=value=>value?timestamp.format(value*1000):t.unavailable;
function age(now,updated) {
  if (!updated) return "—";
  const n=now-updated;
  return n<60?t.justNow:n<3600?Math.floor(n/60)+(ko?"분 전":"m ago"):
    n<86400?Math.floor(n/3600)+(ko?"시간 전":"h ago"):Math.floor(n/86400)+(ko?"일 전":"d ago");
}
function el(tag,text,style) {
  const node=document.createElement(tag);
  if (style) node.className=style;
  node.textContent=text;
  return node;
}
async function request(path,init) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try {
    const response=await fetch(path,{cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal,...init});
    if (!response.ok) throw Error(String(response.status));
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function notice(selector,message,problem=false) {
  const node=one(selector);
  node.textContent=message;
  node.hidden=!message;
  node.classList.toggle("problem",problem);
}

function references(device,attr) {
  const ref=links?.results.get(device.id)?.slots.get(attr);
  const rows=[];
  for(const key of ["writers","readers"]) {
    const names=ref?.[key].map(rule=>rule.name+(rule.disabled?" ("+t.disabled+")":""));
    if(!names?.length) continue;
    const label=key==="writers"&&names.length>1?t.writersCount.replace("{n}",names.length):t[key];
    rows.push([label,names.join(", ")]);
  }
  if(ref?.conflict) rows.push([t.issue,ref.keyConflict?t.keyConflict:t.formatConflict]);
  if(!ref?.complete||!rows.length) rows.push([t.related,!ref?t.unchecked:ref.complete?t.noLinks:t.partial]);
  return rows;
}

function display(node,row,value) {
  if (row.status!=="ready") node.replaceChildren(el("span",reason(row.status),"warn"));
  else if (row.kind==="message") node.replaceChildren(el("strong",value.title),el("span",value.body,"body"));
  else if (row.kind==="boolean") node.textContent=value===1?t.trueValue:t.falseValue;
  else if (row.kind==="bool") node.textContent=value?t.boolTrue:t.boolFalse;
  else {
    node.textContent=value;
    if (row.unit!=="-") node.append(el("small"," "+row.unit));
  }
}

function fields(device,attr,row) {
  const list=el("dl","");
  const add=(label,value,style)=>list.append(el("dt",label),el("dd",value,style));
  add(t.child,device.label+" · "+device.key);
  add(t.key,row.key);
  const source={integer:"integers",bool:"booleans",message:"notices",text:"messages"}[row.kind]??"numbers";
  add(t.attribute,"strc."+source+"."+attr);
  add(t.type,names[row.kind]);
  if (row.unit!=="-") add(t.unit,row.unit);
  add(t.success,date(row.updated));
  add(t.status,row.status==="ready"?t.ready:reason(row.status)+" · "+row.status);
  if(links) for(const [label,text] of references(device,attr)) add(label,text,label===t.issue?"warn":"linked");
  return list;
}

// Serialize optional reads so expanding many rows cannot occupy all LAN clients.
let pending=Promise.resolve();
function variable(device,attr,row,now,opened) {
  const item=copy("#slot"), result=one(".result",item), stamp=one("time",item);
  item.dataset.id=[device.id,attr,row.key].join("/");
  item.classList.toggle("issue",row.status!=="ready"||!!links?.results.get(device.id)?.slots.get(attr)?.conflict);
  item.classList.toggle("waiting",row.status==="stale");
  one(".tag",item).textContent=attr;
  one(".name",item).textContent=row.label;
  stamp.textContent=age(now,row.updated);
  stamp.title=date(row.updated);
  display(result,row,row.value);
  if (row.more) result.append("…");
  item.dataset.search=[device.label,device.key,attr,row.label,row.key,result.textContent].join(" ").toLowerCase();
  if(links) item.dataset.search+=" "+references(device,attr).map(r=>r[1]).join(" ").toLowerCase();
  // Reuse only a currently open result from the same child, binding and publication.
  const previous=opened.get(item.dataset.id);
  if (row.more&&previous?.sequence===row.more) {
    item.full=previous;
    display(result,row,previous.value);
  }
  let loading=false;
  item.ontoggle=()=>{
    if (!item.open) return;
    if (!one("dl",item)) {
      const actions=el("div",links?"":t.unchecked,"actions"),button=el("button",t.release,"release");
      button.disabled=refresh.disabled||!state;
      button.onclick=()=>release(device,attr,row);
      actions.append(button);
      item.append(fields(device,attr,row),actions);
    }
    if (loading||!row.more||item.full) return;
    loading=true;
    pending=pending.then(async()=>{
      try {
        if (!item.isConnected||!item.open) return;
        result.textContent=t.loading;
        const value=await request("/api/text/"+device.id+"/"+attr+"/"+row.more);
        if (!item.isConnected) return;
        display(result,row,value);
        item.full={sequence:row.more,value};
      } catch {
        result.replaceChildren(el("span",t.fullTextError,"warn"));
      } finally {
        loading=false;
      }
    });
  };
  return item;
}

function group(device,now,opened,counts) {
  const card=copy("#card"), used=one(".used",card), tray=one(".free",card);
  card.className=device.role;
  card.dataset.search=(device.label+" "+device.key).toLowerCase();
  one(device.role==="calculator"?".textIcon":".calcIcon",card).remove();
  one("h2",card).textContent=device.label;
  const [target,code]=device.status.split(" · ");
  const problem=code||target;
  if (problem!=="ready"&&device.rows[target]?.status!==problem) {
    const alert=one(".alert",card);
    alert.hidden=false;
    alert.textContent=(code?target+" · ":"")+reason(problem)+(errors[problem]?"":" · "+problem);
    counts.issue++;
  }
  if (device.id==null) {
    used.remove();
    return card;
  }
  const free=slots.filter(attr=>!device.rows[attr]);
  one("b",used).textContent=slots.length-free.length;
  one("span",used).textContent=slots.length;
  if (free.length) {
    tray.id="free-"+device.id;
    used.setAttribute("aria-controls",tray.id);
    const available=t.unassigned.replace("{n}",free.length);
    used.setAttribute("aria-label",t.usage+" "+(slots.length-free.length)+" / "+slots.length+" · "+available);
    const view=links?.results.get(device.id);
    one("p",tray).textContent=available+(view?.complete?"":" · "+(view?t.partial:t.reservations));
    one("div",tray).append(...free.map(attr=>el("span",attr,"tag")));
    if(view) for(const attr of free) {
      const ref=view.slots.get(attr);
      if(ref.readers.length||ref.writers.length)
        tray.append(el("p",attr+" · "+references(device,attr).map(r=>r.join(" · ")).join(" / "),"linked"));
    }
    used.onclick=()=>{
      tray.hidden=!tray.hidden;
      used.setAttribute("aria-expanded",String(!tray.hidden));
    };
    if (opened.has(tray.id)) used.click();
  } else {
    used.replaceWith(el("span",slots.length+" / "+slots.length,"used"));
  }
  for (const attr of slots) {
    const row=device.rows[attr];
    if (!row) continue;
    const item=variable(device,attr,row,now,opened);
    counts.all++;
    counts[device.role]++;
    if (item.classList.contains("issue")) counts.issue++;
    card.append(item);
    if (opened.has(item.dataset.id)) item.open=true;
  }
  return card;
}

let filter="all";
function apply() {
  const terms=input.value.toLowerCase().trim().split(/\s+/);
  const matches=node=>terms.every(t=>node.dataset.search.includes(t));
  for (const tab of tabs) tab.setAttribute("aria-pressed",String(tab.dataset.filter===filter));
  for (const card of main.children) {
    const allowed=filter==="all"||filter==="issue"||card.classList.contains(filter);
    for (const item of card.querySelectorAll(".slot")) {
      item.hidden=!matches(item)||(filter==="issue"&&!item.classList.contains("issue"));
    }
    const showGroup=matches(card)&&(filter!=="issue"||!one(".alert",card).hidden);
    card.hidden=!allowed||!(showGroup||one(".slot:not([hidden])",card));
  }
  const empty=one("#empty");
  empty.hidden=!!one("section:not([hidden])",main);
  empty.textContent=!main.children.length?t.empty:filter==="issue"&&!input.value?t.clear:t.noResults;
}

function render() {
  const {now,children}=state;
  const opened=new Map([...main.querySelectorAll("details[open],.free:not([hidden])")]
    .map(node=>[node.dataset.id||node.id,node.full]));
  const counts={all:0,calculator:0,text:0,issue:0};
  children.sort((a,b)=>a.role.localeCompare(b.role)||a.key.localeCompare(b.key,locale,{numeric:true}));
  main.replaceChildren(...children.map(device=>group(device,now,opened,counts)));
  for (const tab of tabs) one("b",tab).textContent=counts[tab.dataset.filter];
  one(".bar time").textContent=clock.format(now*1000);
  apply();
}

function updateLookup() {
  lookup.disabled=refresh.disabled||!pat.value.trim()||!state?.children.some(d=>d.id);
}
function lock(busy) {
  refresh.disabled=busy;
  toggle.disabled=busy&&!activeLookup;
  pat.disabled=busy;
  updateLookup();
  for(const button of main.querySelectorAll(".release")) button.disabled=busy||!state;
}
function setPanel(open) {
  panel.hidden=!open;
  toggle.setAttribute("aria-expanded",String(open));
  if(open) {window.scrollTo(0,0);pat.focus()}
  else {pat.value="";lookup.disabled=true}
}
toggle.onclick=()=>{
  if(activeLookup) activeLookup.abort();
  setPanel(panel.hidden);
};
pat.oninput=updateLookup;
pat.onkeydown=e=>{
  if(e.key==="Enter") lookup.click();
  if(e.key==="Escape") toggle.click();
};
window.addEventListener("pagehide",()=>{setPanel(false);activeLookup?.abort()});

lookup.onclick=async()=>{
  if(refresh.disabled||lookup.disabled) return;
  const controller=activeLookup=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  lock(true);
  notice("#operation","");
  notice("#ruleStatus",t.checking);
  try {
    const done=lookupRules(pat.value.trim(),state.children.filter(d=>d.id),location.origin,controller.signal);
    pat.value="";
    links=await done;
    notice("#ruleStatus",(links.complete?t.summary.replace("{n}",links.count):t.partial)+" "+t.scope,!links.complete);
    setPanel(false);
  } catch(error) {
    links=null;
    notice("#ruleStatus",panel.hidden?"":(["denied","limited","mapping"].includes(error.message)?t[error.message]:t.lookupError),true);
  } finally {
    clearTimeout(timer);
    activeLookup=null;
    toggle.classList.toggle("loaded",!!links);
    lock(false);
    render();
  }
};

async function update() {
  if (refresh.disabled) return;
  lock(true);
  notice("#operation","");
  await reload();
  lock(false);
}
async function reload() {
  setPanel(false);
  notice("#ruleStatus","");
  toggle.classList.remove("loaded");
  links=null;
  try {
    state=await request("/api/state");
    render();
    notice("#error","");
  } catch {
    state=null;
    notice("#error",main.children.length?t.refreshError:t.connectionError);
    if (!main.children.length) one("#empty").hidden=true;
  }
}

async function release(device,attr,row) {
  if(refresh.disabled||!state) return;
  const label=device.label+" · "+attr;
  const value=el("span","");
  display(value,row,row.value);
  const text=row.kind==="message"?[...value.children].map(n=>n.textContent).join(" · "):value.textContent;
  const warning=[t.question,label+" · "+row.label+" ("+row.key+")",text+(row.more?"…":""),"",t.impact,"",
    ...references(device,attr).map(r=>r.join(" · ")),t.scope].join("\n");
  if(!confirm(warning)) return;
  lock(true);
  let result;
  try {
    result=await request("/api/release",{method:"POST",body:"",mode:"same-origin",referrerPolicy:"same-origin",
      headers:{"X-Rules-Kit-Release":[device.id,attr,row.key,row.revision].join(" ")}});
  } catch(error) {
    result={error:error.message};
  } finally {
    await reload();
    lock(false);
  }
  const child=state?.children.find(d=>d.id===device.id&&d.key===device.key);
  const ok=result?.released===true&&child&&!child.rows[attr];
  const status=ok?t.released:result?.error==="409"?t.changed:/^4/.test(result?.error)?t.rejected:t.uncertain;
  notice("#operation",label+" · "+status,!ok);
  one("#operation").scrollIntoView({block:"center"});
}

for (const tab of tabs) tab.onclick=()=>{
  filter=tab.dataset.filter;
  apply();
  window.scrollTo(0,0);
};
search.onclick=()=>{
  const box=one("#query");
  box.hidden=!box.hidden;
  search.setAttribute("aria-expanded",String(!box.hidden));
  if (box.hidden) { input.value=""; apply(); search.focus(); }
  else input.focus();
};
input.oninput=()=>{apply();window.scrollTo(0,0)};
input.onkeydown=e=>{if(e.key==="Escape") search.click()};
refresh.onclick=update;
update();
