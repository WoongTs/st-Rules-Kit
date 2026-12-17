import { checkVariableAuthoring, sourceMeasure, type SourceFact } from "./authoring.ts";
import { readOperands, type VariableReport } from "./check.ts";
import { calculate, compose, record } from "./preview.ts";
import { commonMeasure, formula, templateNumber, units, type Measure } from "./formula.ts";
import { calculatorOutputs, selectOutput, ids, protocol, roles, slotCommands, layout, slotAddress, type Role, type SlotCommand } from "./slot-model.ts";

const fail = (error: string) => ({ok:false as const, error});
const name = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const label = (s:unknown, max:number) => typeof s === "string" && /\S/.test(s) &&
  !/[\x00-\x1f\x7f]/.test(s) && new TextEncoder().encode(s).length <= max;
const validCommand = (command:string):command is SlotCommand => Object.hasOwn(slotCommands, command);

export function evaluateSlot(role: Role, command:string, args:readonly unknown[], measures?:Map<string,Measure>,
  warn?: (code:string, argument?:number)=>void) {
  if (!validCommand(command) || !Object.hasOwn(roles,role) || !roles[role].includes(command)) return fail("bad_role");
  if (args.length !== slotCommands[command].length) return fail("arity");
  const [slot,key,operation,title,unit] = args;
  if (typeof slot !== "string" || !Object.hasOwn(layout,slot)) return fail("bad_slot");
  if (typeof key !== "string" || !name.test(key)) return fail("bad_key");
  if (!label(title,48)) return fail("bad_label");
  if (typeof operation !== "string" || args.slice(4,-1).some(x=>typeof x !== "string")) return fail("bad_text");
  const values = args.at(-1);
  if (role === "calculator" && !label(unit,16)) return fail("bad_unit");
  const [output,expression]=selectOutput(command,operation);
  try {
    const compute = command === "compute";
    const result = compute ? calculate(operation,values) : role==="calculator" ?
      {ok:true as const,value:formula(expression,values,measures,unit as string,warn)} :
      compose(operation,args.slice(4,-1) as string[],values,
        (source,inputs,used,index)=>templateNumber(source,inputs,used,measures,code=>warn?.(code,4+index)));
    if (result.ok && measures && (compute || role==="text") && operation !== "none" && record(values)) {
      // Text templates may also contain numeric display fields (e.g. a limit).
      const pair = operation === "subtract" || operation === "divide";
      const keys = compute && !pair ? Object.keys(values) : ["left","right"];
      const inputs = keys.map(key => measures.get(key));
      let derived: Measure | undefined;
      if (pair || (operation === "multiply" && !compute)) {
        derived = units(operation, inputs[0], inputs[1], warn);
      } else if (operation === "multiply") {
        const measured = inputs.filter((m): m is Measure => m !== undefined);
        if (measured.length > 1) {
          // Preserve the declared product unit without inferring dimensions.
          warn?.("unverified_product_unit");
          derived = {unit:unit as string};
        } else derived = measured[0];
      } else {
        derived = commonMeasure(inputs, warn);
      }
      const expected = derived ? derived.unit : "-";
      if (compute && expected && expected !== unit) warn?.("unit_mismatch");
      if (derived && role === "text") return {...result, derived};
    }
    if (result.ok && output==="bool") {
      if (unit!=="-") return fail("bad_unit");
      if (!("booleanResult" in result.value)) return fail("bad_formula");
    }
    if (result.ok && output==="integer") {
      const v=result.value;
      const n="numberResult" in v ? v.numberResult : Number("booleanResult" in v && v.booleanResult);
      if (typeof n!=="number" || !Number.isFinite(n)) return fail("nonfinite");
      const rounded = Math.sign(n)*Math.round(Math.abs(n)) || 0;
      if (rounded < -2147483648 || rounded > 2147483647) return fail("nonfinite");
      return {ok:true as const,value:{numberResult:rounded}};
    }
    return result;
  } catch (error) { return fail(error instanceof Error ? error.message : "invalid"); }
}

type Binding = {state:string;label:string;kind:string;unit:string};
type DeviceBinding = Binding | {key:string;status:string;kind?:string;unit?:string;label?:string};

// A public error state identifies an occupied slot, but does not disclose its key.
// The LAN dashboard knows the internal key even during an error.
function bindingKey(binding?:DeviceBinding|null) {
  if (!binding) return undefined;
  const key="state" in binding ? binding.state : binding.key;
  return typeof key==="string" && name.test(key) ? key : undefined;
}

function outputKind(command:SlotCommand,expression:string) {
  if(command==="renderText") return "text";
  if(command==="renderMessage") return "message";
  const [kind]=selectOutput(command,expression);
  // Plain comparisons publish 0/1, distinct from typed booleans and other numbers.
  return command==="formula" && kind==="number" && /[<>]|==|!=/.test(expression) ? "boolean" : kind;
}

export type SlotEvidence = {
  deviceId:string; parentDeviceId:string; variableKey:string; role:Role;
  registration:{childId:string;bridgeId:string;role:Role;key:string};
  protocolVersion:string; capabilityId:string; capabilityVersion:number;
  // Include both allocated slots and reservations in other, not-yet-run Rules.
  slots:Record<string, Binding | null>;
  references?:ReturnType<typeof inspectSlotReferences>;
};

export type SlotSourceFact=SourceFact & {binding?:{expectedKey:string;state:string}};
export function previewSlot(action:unknown, evidence:SlotEvidence, facts:readonly SlotSourceFact[],
  options: { expectedUnits?:Record<string,string>; requiresCurrentReading?:boolean;writerRuleId?:string } = {}) {
  if (!record(action) || !record(action.command) || !evidence?.registration ||
      !Array.isArray(action.command.devices) || action.command.devices.length !== 1 ||
      action.command.devices[0] !== evidence.deviceId) return fail("unverified_target");
  const {role,deviceId,parentDeviceId,registration:reg} = evidence;
  if (!deviceId || !parentDeviceId || deviceId === parentDeviceId || reg.bridgeId !== parentDeviceId ||
      reg.childId !== deviceId || !name.test(evidence.variableKey) || reg.key !== evidence.variableKey ||
      reg.role !== role || !Object.hasOwn(roles,role)) return fail("unverified_target");
  if (evidence.protocolVersion !== protocol || evidence.capabilityVersion !== 1) return fail("unverified_version");
  const list = action.command.commands;
  if (!Array.isArray(list) || list.length !== 1 || !record(list[0])) return fail("arity");
  const inv = list[0];
  if (inv.component !== "main" || inv.capability !== ids[role] || evidence.capabilityId !== inv.capability ||
      Object.keys(inv).some(k=>!["component","capability","command","arguments"].includes(k))) return fail("unsupported_capability");
  const {command, arguments:args} = inv;
  if (typeof command !== "string" || !validCommand(command) || !roles[role].includes(command)) return fail("bad_role");
  if (!Array.isArray(args) || args.length !== slotCommands[command].length) return fail("arity");
  const prefix:string[] = [];
  for (const a of args.slice(0,-1)) {
    if (!record(a) || Object.keys(a).length !== 1 || typeof a.string !== "string") return fail("bad_text");
    prefix.push(a.string);
  }
  const [slot,key] = prefix;
  if (!Object.hasOwn(layout,slot) || !evidence.slots || !Object.hasOwn(evidence.slots,slot)) return fail("bad_slot");
  const address=slotAddress(role,slot,command,prefix[2]);
  const binding={state:key,label:prefix[3],kind:outputKind(command,prefix[2]),unit:role==="calculator"?prefix[4]:"-"};
  const current=evidence.slots[slot];
  if(current!==null && (bindingKey(current)!==key || current.kind!==binding.kind || current.unit!==binding.unit))
    return fail("conflict");
  if (Object.entries(evidence.slots).some(([other,m])=>other!==slot && bindingKey(m)===key)) return fail("conflict");
  const refs=evidence.references;
  let multipleWriters=false;
  if(refs) {
    if(!refs.complete || refs.deviceId!==deviceId || refs.role!==role) return fail("unverified_references");
    const row=refs.slots.find(r=>r.slot===slot);
    if(!row || row.conflict || (!row.available && row.key!==key) ||
      (row.kind!==undefined && row.kind!==binding.kind) || (row.unit!==undefined && row.unit!==binding.unit) ||
      refs.slots.some(r=>r.slot!==slot && r.key===key)) return fail("conflict");
    multipleWriters=row.writers.some(id=>id!==options.writerRuleId);
  }
  const report:VariableReport = {matched:1,errors:[],sources:[]};
  const map = readOperands(args.at(-1), "arguments["+(args.length-1)+"]", "slot", report);
  if (!map) return fail(report.errors[0].code);
  const audit = checkVariableAuthoring(report,facts,options);
  if (!audit.ready) return fail(audit.holds[0].code);
  const measures = new Map<string,Measure>();
  for (const source of report.sources) {
    const numericOutput=calculatorOutputs.some(cap=>cap===source.capability);
    if (source.deviceId === deviceId) {
      if (source.component!=="main") return fail("bad_component");
      if (source.attribute===address.result.attribute &&
          (numericOutput || source.capability===address.result.capability || source.capability===ids.sequence || role==="text"&&source.capability===ids.content)) return fail("self_reference");
      if (!(role==="calculator"?numericOutput:source.capability===ids.content) || !Object.values(layout).includes(source.attribute)) return fail("bad_source");
    }
    const fact = facts.find(f=>f.deviceId===source.deviceId && f.component===source.component &&
      f.capability===source.capability && f.attribute===source.attribute);
    if (fact?.value === undefined) return fail("missing_sample");
    if (numericOutput || source.capability===ids.content) {
      if (source.component!=="main" || !Object.values(layout).includes(source.attribute)) return fail("bad_source");
      if (fact.stale || fact.online===false) return fail("stale");
      if (!fact.binding || typeof fact.binding.expectedKey!=="string" || !name.test(fact.binding.expectedKey) ||
          fact.binding.state!==fact.binding.expectedKey) return fail("unverified_binding");
    }
    map.set(source.key,fact.value as number|string|boolean);
    if (fact.type === "number") measures.set(source.key,sourceMeasure(fact));
  }
  if(multipleWriters) audit.warnings.push({code:"multiple_writers",path:"arguments[0]"});
  const warn=(code:string,argument=2)=>{
    const path="arguments["+argument+"]";
    if(!audit.warnings.some(w=>w.code===code&&w.path===path)) audit.warnings.push({code,path});
  };
  const value = evaluateSlot(role,command,[...prefix,Object.fromEntries(map)],measures,warn);
  if (!value.ok) return value;
  for (const [key,unit] of Object.entries(options.expectedUnits ?? {})) {
    const measure = key === "result" && "derived" in value ? value.derived : measures.get(key);
    if (!measure || (measure.unit && measure.unit!==unit)) warn("display_unit_mismatch");
  }
  const v=value.value;
  const published="booleanResult" in v ? (address.result.capability===ids.bool?v.booleanResult:Number(v.booleanResult)) : "numberResult" in v ? v.numberResult :
    "textResult" in v ? v.textResult : v;
  return {...value, address, published, binding, warnings:audit.warnings};
}

type Reference = {
  slot:string; attribute:string; key?:string; kind?:string; unit?:string;
  writers:string[]; readers:string[]; keyConflict:boolean; typeConflict:boolean;
};

// Scan supplied Rules, including disabled and not-yet-run writers. No API calls.
export function inspectSlotReferences(deviceId:string, role:Role, bindings:Record<string,DeviceBinding>,
  rules:readonly {id:string;actions:unknown[]}[], complete=false) {
  const rows = new Map<string,Reference>();
  const outputs=role==="calculator"?calculatorOutputs:[ids.content,ids.notice];
  for (const [slot,attribute] of Object.entries(layout)) {
    const binding=bindings[attribute];
    const row:Reference={slot,attribute,key:bindingKey(binding),kind:binding?.kind,unit:binding?.unit,
      writers:[],readers:[],keyConflict:false,typeConflict:false};
    rows.set(slot,row);
  }
  const unresolved=new Set<string>();
  function visit(node:unknown,id:string) {
    if(Array.isArray(node)) { for(const item of node) visit(item,id); return; }
    if(!record(node)) return;
    const d=node.device;
    if(record(d) && Array.isArray(d.devices) && d.devices.includes(deviceId) &&
       (outputs.some(cap=>cap===d.capability)||d.capability===ids.sequence||d.capability===ids[role]&&d.attribute==="bindings")) {
      const attr=d.attribute==="bindings" && typeof d.path==="string"
        ? /^\$\.value\.(var[A-T])\.(?:state|status|key)$/.exec(d.path)?.[1] : d.attribute;
      const row=typeof attr==="string" ? rows.get(attr) : undefined;
      if(!row || (d.component??"main")!=="main") unresolved.add(id);
      else if(!row.readers.includes(id)) row.readers.push(id);
    }
    const dest=node.command;
    if(record(dest) && Array.isArray(dest.devices) && dest.devices.includes(deviceId)) {
      if(!Array.isArray(dest.commands)) unresolved.add(id);
      else for(const cmd of dest.commands) {
        if(!record(cmd)) {unresolved.add(id); continue;}
        if(cmd.capability!==ids[role]) continue;
        const [s,k,op,,u]=Array.isArray(cmd.arguments)?cmd.arguments:[];
        const row=rows.get(s?.string);
        if(!row || typeof cmd.command!=="string" || !validCommand(cmd.command) ||
          !roles[role].includes(cmd.command) || (cmd.component??"main")!=="main" ||
          typeof k?.string!=="string" || !name.test(k.string)) { unresolved.add(id); continue; }
        if(row.key && row.key!==k.string) row.keyConflict=true;
        row.key??=k.string;
        if(!row.writers.includes(id)) row.writers.push(id);
        if(role==="calculator" && (typeof op?.string!=="string" || typeof u?.string!=="string")) {
          unresolved.add(id); continue;
        }
        const kind=outputKind(cmd.command,op?.string);
        const unit=role==="calculator"?u.string:"-";
        if((row.kind!==undefined && row.kind!==kind) || (row.unit!==undefined && row.unit!==unit)) row.typeConflict=true;
        row.kind??=kind;
        row.unit??=unit;
      }
    }
    for(const child of Object.values(node)) visit(child,id);
  }
  for(const rule of rules) {
    if(!rule.id||!Array.isArray(rule.actions)) unresolved.add(rule.id);
    else visit(rule.actions,rule.id);
  }
  const known=complete && !unresolved.size && Object.keys(bindings).every(a=>rows.has(a));
  const slots=[...rows.values()].map(row=>{
    const referenced=!!(row.readers.length||row.writers.length);
    const binding=bindings[row.attribute];
    const key=binding ? bindingKey(binding) : row.key;
    const keyConflict=row.keyConflict || !!row.key && [...rows.values()].some(r=>r!==row && r.key===row.key);
    const conflict=keyConflict || row.typeConflict;
    return {...row,key,keyConflict,conflict,multipleWriters:row.writers.length>1,shared:row.readers.length>1,
      available:known&&!referenced&&!binding,
      releasable:known&&!conflict&&!referenced&&!!key};
  });
  return {deviceId,role,complete:known,slots,unresolved:[...unresolved],firstFree:slots.find(r=>r.available)?.slot};
}

// Management draft only. Never place this in a recurring automation.
export function previewSlotRelease(refs:ReturnType<typeof inspectSlotReferences>, slot:string, key:string) {
  if(!refs.complete || !refs.deviceId) return fail("unverified_references");
  const row=refs.slots.find(r=>r.slot===slot);
  if(!row?.releasable || row.key!==key) return fail("conflict");
  return {ok:true as const,deviceId:refs.deviceId,component:"main",capability:ids[refs.role],
    command:"releaseSlot",arguments:[slot,key]};
}
