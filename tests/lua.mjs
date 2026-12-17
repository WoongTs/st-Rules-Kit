import {execFileSync} from "node:child_process";
const lua = process.platform === "win32" ? "lua53.exe" : "lua";
for(const suite of ["variables", "slots"]) {
  execFileSync(lua, ["-E", "tests/" + suite + ".lua"], {stdio:"inherit"});
}
