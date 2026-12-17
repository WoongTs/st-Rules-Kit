// Shared device definitions, profiles and generated guide fields.
import registration from "../driver/registration.json" with {type:"json"};
import bridge from "./bridge.json" with {type:"json"};
import schemas from "./schemas.json" with {type:"json"};
import { ids as slotIds, layout, roles, management, slotCommands, protocol } from "../lib/slot-model.ts";
import { guideText } from "../guides/guide.mjs";
import { operations } from "../lib/preview.ts";
import { detailView } from "./i18n.mjs";
export { guideText };

// These standalone cards are outside the pinned Rule protocol.
const ids = { ...slotIds, address: "strc.address", overview: "strc.overview" };

const string = {type:"string"};
const attr = (value = string) => ({schema:{type:"object",properties:{value},required:["value"],additionalProperties:false}});
const status = attr();
const protocolVersion = attr({...string,enum:[protocol]});
const binding = {
  type:"object", properties:{state:string,label:string,unit:string,kind:string},
  required:["state","label","unit","kind"],additionalProperties:false
};
const perVariable = schema => Object.fromEntries(Object.values(layout).map(a=>[a,structuredClone(schema)]));
const guideHint = `Read the parent's main / ${ids.guide} deviceStatus for shared slot and trigger rules.`;
const common = {protocolVersion,variableKey:attr(),status,displayStatus:attr(),usage:attr(),bindings:attr({
  type:"object",description:guideHint+" This capability's deviceStatus includes command syntax and examples.",
  properties:perVariable(binding),additionalProperties:false
})};
const commands = role => Object.fromEntries([...roles[role],...management].map(name => [name,{
  name, arguments:slotCommands[name].map(key => ({
    name:key,optional:false,schema:key==="values" ? schemas.values :
      key==="operation" ? {...string,enum:role==="text" ? ["none",...operations] : [...operations]} :
      key==="slot" ? {...string,enum:Object.keys(layout)} : string
  }))
}]));
const view = (role,key) => ({dashboard:{states:key?[{label:"{{"+key+".value}}"}]:[],actions:[]},
  detailView:role?detailView(role):[],automation:{conditions:[],actions:[]}});
const hidden = view();
// Only the guide fields are read-only. Child command capabilities also carry live slot state.
export const guideSchemas = Object.fromEntries(Object.entries(guideText).map(([role,fields])=>[role,{
  attributes:Object.fromEntries(Object.keys(fields).map(name=>[name,attr(name==="overview" ?
    {...string,description:"Read this capability's deviceStatus for shared guidance and the selected child's deviceStatus for examples."} : string)])),
  commands:{}
}]));
const childCapability = (role,name)=>({
  name,attributes:{...common,...guideSchemas[role].attributes},commands:commands(role)
});
bridge.attributes.protocolVersion=protocolVersion;
bridge.attributes.children.schema.properties.value.description=guideHint;
export const capabilities = {
  bridge,guide:{name:"Rule Guide For AI",...guideSchemas.guide},
  overview:{name:"Overview",attributes:{summary:attr()},commands:{}},
  address:{name:"Address",attributes:{url:attr()},commands:{}},
  calculator:childCapability("calculator","Calculator"),
  text:childCapability("text","Composer"),
  number:{name:"Numbers",attributes:perVariable(schemas.number),commands:{}},
  integer:{name:"Integers",attributes:perVariable(attr({type:"integer",minimum:-2147483648,maximum:2147483647})),commands:{}},
  bool:{name:"Booleans",attributes:perVariable(attr({type:"boolean"})),commands:{}},
  content:{name:"Messages",attributes:perVariable(schemas.content),commands:{}},
  notice:{name:"Notices",attributes:perVariable(schemas.notice),commands:{}},
  sequence:{name:"Sequences",attributes:perVariable(schemas.sequence),commands:{}}
};
export const presentations={bridge:view("bridge"),guide:hidden,
  calculator:view("calculator","usage"),text:view("text","usage"),
  overview:view("overview","summary"),address:view("address"),
  number:hidden,integer:hidden,bool:hidden,content:hidden,notice:hidden,sequence:hidden};
const component=(id,...names)=>({id,capabilities:names.map(k=>({id:ids[k],version:1})),categories:[{name:"Others"}]});
const components=(role,...values)=>[component("main",role,...values,"sequence")];
export const profiles = {
  "strc-slot-bridge":[component("main","overview","address","bridge","guide")],
  "strc-composer":components("text","content","notice"),"strc-calculator":components("calculator","number","integer","bool")
};
export const build = {ids,layout,roles,management,varCount:Object.keys(layout).length,networkId:registration.networkId};
