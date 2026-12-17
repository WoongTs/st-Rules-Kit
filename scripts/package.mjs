// Build isolated artifacts only. No CLI process, credentials, HTTP or hub access.
import { writeFile, mkdir } from "node:fs/promises";
import JSZip from "jszip";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sources } from "./sources.mjs";
import { saveArchive } from "./archive.mjs";
import { capabilities, presentations, guideText, build } from "../capabilities/model.mjs";
import { translations } from "../capabilities/i18n.mjs";

const dist=fileURLToPath(new URL("../dist/",import.meta.url));
const zip=new JSZip();
const files=await sources();
for (const [name,data] of files) zip.file(name,data);
await saveArchive(JSZip,zip,files,dist,"rules-kit-1.1.zip");
for (const [type,items] of Object.entries({capabilities,presentations})) {
  await mkdir(join(dist,type),{recursive:true});
  await Promise.all(Object.entries(items).map(([key,value])=>writeFile(join(dist,type,build.ids[key]+".json"),JSON.stringify(value,null,2)+"\n")));
}
await writeFile(join(dist,"guide.json"),JSON.stringify(guideText,null,2)+"\n");
await Promise.all(Object.entries(translations).map(async ([role,files])=>{
  const dir=join(dist,"translations",build.ids[role]);
  await mkdir(dir,{recursive:true});
  await Promise.all(files.map(data=>writeFile(join(dir,data.tag+".json"),JSON.stringify(data,null,2)+"\n")));
}));
