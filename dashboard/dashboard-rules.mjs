import {inspectSlotReferences} from "../lib/slots.ts";
import {ids} from "../lib/slot-model.ts";

const api="https://api.smartthings.com";
const address="strc.address";
const uuid=/^(?:[\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
const supports=(d,cap)=>d.components?.some(c=>c.id==="main"&&c.capabilities?.some(v=>v.id===cap));
const fail=code=>{throw new Error(code)};

// A PAT lives only for this invocation. Never follow an upstream URL with the
// credential: extract paging parameters, then rebuild the original request.
export async function lookupRules(token,children,origin,signal) {
  async function get(path,query) {
    const url=new URL("/v1/"+path,api);
    if(query) url.search=query.toString();
    const res=await fetch(url,{signal,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",
      cache:"no-store",headers:{Authorization:"Bearer "+token}});
    if(res.status===401||res.status===403) fail("denied");
    if(res.status===429) fail("limited");
    if(!res.ok) fail("unavailable");
    return res.json();
  }

  async function list(path,base,allowPartial=false) {
    const seen=new Set(),items=[];
    let query=base;
    while(true) {
      try {
        if(seen.has(query.toString())||seen.size>=100) fail("incomplete");
        seen.add(query.toString());
        const page=await get(path,query);
        const rows=Array.isArray(page)?page:page?.items;
        if(!Array.isArray(rows)) fail("incomplete");
        items.push(...rows);
        const next=page._links?.next;
        if(next==null) return {items,complete:true};
        if(!next.href||typeof next.href!=="string") fail("incomplete");
        const u=new URL(next.href,api+"/v1/"+path);
        if(u.origin!==api||u.username||u.password||u.hash||
            !["/"+path,"/v1/"+path].includes(u.pathname)) fail("incomplete");
        query=new URLSearchParams(base);
        for(const [name,value] of u.searchParams){
          if(base.has(name)) {
            if(!base.getAll(name).includes(value)) fail("incomplete");
          } else if(/^(?:max|offset|page|limit|pageSize|pageToken|cursor)$/.test(name)) {
            query.set(name,value);
          } else fail("incomplete");
        }
      } catch(error) {
        if(!allowPartial||!items.length||signal.aborted||error.message==="denied") throw error;
        return {items,complete:false};
      }
    }
  }

  // The LAN response contains only session-local IDs. Resolve the parent by its
  // published dashboard address, then match its exact registered child keys.
  const filter=new URLSearchParams({capabilitiesMode:"or"});
  for(const cap of [address,ids.calculator,ids.text]) filter.append("capability",cap);
  const {items:devices}=await list("devices",filter);
  const parents=[];
  for(const d of devices.filter(d=>supports(d,address)&&supports(d,ids.bridge))) {
    if(!uuid.test(d.deviceId)||!uuid.test(d.locationId)) fail("mapping");
    const status=await get("devices/"+d.deviceId+"/components/main/capabilities/"+address+"/status");
    if(status?.url?.value===origin) parents.push(d);
  }
  if(parents.length!==1) fail("mapping");
  const [parent]=parents, locationId=parent.locationId;
  const mapped=new Map();
  for(const child of children) {
    const found=devices.filter(d=>d.parentDeviceId===parent.deviceId&&d.locationId===locationId&&
      d.edgeChild?.parentAssignedChildKey===child.key&&supports(d,ids[child.role]));
    if(child.id&&found.length===1&&uuid.test(found[0].deviceId)) mapped.set(child.id,found[0].deviceId);
  }
  if(!mapped.size) fail("mapping");
  const query=new URLSearchParams({locationId});
  const page=await list("rules",query,true);
  const rules=[],names=new Map();
  let complete=page.complete;
  for(const summary of page.items) {
    const id=summary?.id??summary?.ruleId;
    if(!uuid.test(id)||names.has(id)) {complete=false;continue}
    try {
      const rule=Array.isArray(summary.actions)&&summary.actions.length?summary:await get("rules/"+id,query);
      if((rule.id??rule.ruleId)!==id||!Array.isArray(rule.actions)||!rule.actions.length||
          (rule.locationId&&rule.locationId!==locationId)||
          (rule.ownerType==="Location"&&rule.ownerId&&rule.ownerId!==locationId)) fail("incomplete");
      rules.push({id,actions:rule.actions});
      names.set(id,{name:rule.name||summary.name||id,disabled:(rule.status??summary.status)==="Disabled"});
    } catch(error) {
      if(signal.aborted||["denied","limited"].includes(error.message)) throw error;
      complete=false;
    }
  }
  const results=new Map();
  for(const child of children) {
    const id=mapped.get(child.id);
    if(!id) continue;
    const view=inspectSlotReferences(id,child.role,child.rows,rules,complete);
    const slots=new Map();
    for(const row of view.slots) {
      slots.set(row.slot,{writers:row.writers.map(id=>names.get(id)),readers:row.readers.map(id=>names.get(id)),
        conflict:row.conflict,keyConflict:row.keyConflict,complete:view.complete});
    }
    results.set(child.id,{complete:view.complete,slots});
  }
  return {results,count:rules.length,complete:results.size===children.length&&[...results.values()].every(r=>r.complete)};
}
