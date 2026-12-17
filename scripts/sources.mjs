import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {build as bundle} from "esbuild";
import {stringify} from "yaml";
import {guideSource} from "./guide-source.mjs";
import {guideSchemas, profiles, guideText, build} from "../capabilities/model.mjs";
import {webText,types,errors} from "../capabilities/i18n.mjs";

import registration from "../driver/registration.json" with {type:"json"};

// A development build can omit the registered child presentations.
export const {childViews, packageKey} = registration;

export function lua(value) {
  if (Array.isArray(value)) return "{"+value.map(lua).join(",")+"}";
  if (value && typeof value==="object") return "{"+Object.entries(value).map(([k,v])=>"["+JSON.stringify(k)+"]="+lua(v)).join(",")+"}";
  return JSON.stringify(value);
}
// One static, revalidatable document. Hash the exact inline bytes (including LF).
export async function dashboardAssets() {
  const [template,css,script]=await Promise.all(["html","css","js"].map(async ext=>
    (await readFile(new URL("../dashboard/dashboard."+ext,import.meta.url),"utf8")).replaceAll("\r\n","\n")));
  const strings=JSON.stringify({webText,types,errors}).replaceAll("<","\\u003c");
  const compiled=await bundle({
    stdin:{contents:script.replace('"@@I18N@@"',()=>strings),resolveDir:fileURLToPath(new URL("../dashboard/",import.meta.url))},
    bundle:true,write:false,platform:"browser",format:"iife",target:"es2020",minify:true,charset:"utf8"
  });
  const js=compiled.outputFiles[0].text;
  const digest=s=>createHash("sha256").update(s).digest("base64");
  const html=template.replace("@@SLOTS@@",Object.values(build.layout).join(" "))
    .replace("@@STYLE@@",()=>css).replace("@@SCRIPT@@",()=>js);
  return {html,etag:'"'+digest(html)+'"',style:digest(css),script:digest(js)};
}

export async function sources() {
  const files = new Map();
  function add(name, data) { files.set(name,Buffer.from(data)); }
  const config=await readFile(new URL("../driver/config.yml",import.meta.url),"utf8");
  if (!/^[a-zA-Z0-9_.-]+$/.test(packageKey) || !config.includes("@@PACKAGE_KEY@@")) {
    throw Error("Check packageKey in driver/registration.json and the config.yml template.");
  }
  add("config.yml",config.replace("@@PACKAGE_KEY@@",packageKey));
  for (const [name,components] of Object.entries(profiles)) {
    const profile={name,components};
    const vid=childViews[name],mnmn="SmartThingsCommunity";
    if (vid) profile.metadata={vid,mnmn,presentationId:vid,manufacturerName:mnmn};
    add("profiles/"+name+".yml",stringify(profile,{aliasDuplicateObjects:false}));
  }
  const modules=["init","bridge","variables","formula","slots","web","dashboard"];
  const luaFiles=await Promise.all(modules.map(name=>readFile(new URL("../driver/src/"+name+".lua",import.meta.url))));
  modules.forEach((name,i)=>add("src/"+name+".lua",luaFiles[i]));
  add("src/dashboard_assets.lua","return "+lua(await dashboardAssets())+"\n");
  add("src/slot_build.lua","return "+lua(build)+"\n");
  for (const [role,fields] of Object.entries(guideText)) {
    add("src/ai_"+role+".lua",guideSource(fields,guideSchemas[role]));
  }
  return files;
}
