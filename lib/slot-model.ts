// Rules Kit 1.1. Custom capabilities belong to the strc organization.
export const protocol = "1.1";
export const ids = {
  bridge: "strc.bridge", calculator: "strc.calculator",
  integer: "strc.integers", bool: "strc.booleans",
  text: "strc.composer", number: "strc.numbers",
  content: "strc.messages", notice: "strc.notices", sequence: "strc.sequences",
  guide: "strc.ruleGuideForAi"
} as const;
export const slotCommands = {
  compute: ["slot","key","operation","label","unit","values"],
  formula: ["slot","key","expression","label","unit","values"],
  renderText: ["slot","key","operation","label","template","values"],
  renderMessage: ["slot","key","operation","label","title","body","values"],
  releaseSlot: ["slot","key"]
} as const;
export type SlotCommand = keyof typeof slotCommands;
export type Role = "calculator" | "text";
export const roles: Record<Role, SlotCommand[]> = {
  calculator: ["compute","formula"], text: ["renderText","renderMessage"]
};
export const management = ["releaseSlot"] as const;
// One case-sensitive name for the command, binding, result and sequence.
export const slots = Object.freeze(Array.from("ABCDEFGHIJKLMNOPQRST",letter=>"var"+letter));
export const layout: Readonly<Record<string,string>> = Object.freeze(Object.fromEntries(slots.map(slot=>[slot,slot])));
export const calculatorOutputs = [ids.number,ids.integer,ids.bool] as const;
export function selectOutput(command:SlotCommand|undefined,expression:string):["integer"|"bool"|"number",string] {
  const m=command==="formula" && /^\s*(int|bool)\(([\s\S]*)\)\s*$/.exec(expression);
  return m ? [m[1]==="int"?"integer":"bool",m[2]] : ["number",expression];
}
export function slotAddress(role:Role, slot:string, command?:SlotCommand, expression="") {
  if(!Object.hasOwn(layout,slot)) throw new Error("bad_slot");
  const attribute = slot;
  return {
    result: {component:"main",capability:role==="calculator"?ids[selectOutput(command,expression)[0]]:command==="renderMessage"?ids.notice:ids.content,attribute},
    sequence: {component:"main",capability:ids.sequence,attribute}
  };
}
