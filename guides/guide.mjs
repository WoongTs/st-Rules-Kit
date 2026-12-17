import { ids, layout, slotAddress, slotCommands, protocol } from "../lib/slot-model.ts";
import { operations } from "../lib/preview.ts";

// Keep device examples independent of the evaluation cases. Use the same slot addresses as preview.
const signature = name => `${name}(${slotCommands[name].join(",")})`;
const args = (strings,map) => [...strings.map(string=>({string})),{map}];
const ref = (id,capability,attribute,trigger="Never") =>
  ({device:{devices:[id],component:"main",capability,attribute,trigger}});
const call = (id,capability,command,operands) =>
  ({command:{devices:[id],commands:[{component:"main",capability,command,arguments:operands}]}});
const power = id => ref(id,"powerMeter","power");
const sum = {role:"calculator",slot:"varA",key:"deskLoad"};
const caption = {role:"text",slot:"varF",key:"totalText"};
const childId = role => role==="text" ? "<text>" : "<calculator>";
const sumArgs = args([sum.slot,sum.key,"add","작업대 합계","W"],{
  pc:power("<meterA>"),display:power("<meterB>"),light:power("<meterC>")
});

// The receiver can differ from the child. The sequence and the operand must point to the same slot.
function onResult(role,slot,id,receive,expression) {
  const child = childId(role);
  const {sequence,result}=slotAddress(role,slot,role==="calculator"?"formula":undefined,expression);
  return {if:{
    changes:{id,operand:ref(child,sequence.capability,sequence.attribute,"Always")},
    then:[receive(ref(child,result.capability,result.attribute))]
  }};
}
const formatRules = [
  {
    name:"전력 문구 생성",actions:[{if:{
      changes:{id:"off",equals:{left:ref("<sw>","switch","switch","Always"),right:{string:"off"}}},
      then:[call("<text>",ids.text,"renderText",
        args(["varD","watts","none","W","전력 {{w:1}} W"],{w:power("<meterA>")}))]
    }}]
  },
  {
    name:"전력 문구 읽기",actions:[onResult("text","varD","ready",text=>
      call("<speaker>","speechSynthesis","speak",[text]))]
  }
];
const numberToText = {
  name:"합계 표시",actions:[onResult(sum.role,sum.slot,"total",w=>
    call(childId(caption.role),ids.text,"renderText",args([caption.slot,caption.key,"none","합계","합계 {{w:0}} W"],{w})))]
};
const numberToCommand = {
  name:"안내 음량 적용",actions:[onResult("calculator","varG","volume",value=>
    call("<speaker>","audioVolume","setVolume",[value]),"int(x)")]
};

// A valid slot exposes its key. Missing and failed bindings cannot match it.
function bindingCheck({role,slot,key}) {
  const {device}=ref(childId(role),ids[role],"bindings");
  return {equals:{
    left:{device:{...device,path:`$.value.${slot}.state`}},right:{string:key}
  }};
}
const saved=slotAddress(caption.role,caption.slot).result;
const reuseText = {
  name:"합계 다시 듣기",actions:[{if:{
    changes:{id:"ask",equals:{left:ref("<request>","switch","switch","Always"),right:{string:"on"}}},
    then:[{if:{
      ...bindingCheck(caption),
      then:[call("<speaker>","speechSynthesis","speak",[
        ref(childId(caption.role),saved.capability,saved.attribute)
      ])]
    }}]
  }}]
};

// Each section is emitted only by the device that owns the corresponding capability.
export const guideText = {
  guide: {
    overview: `Rules Kit ${protocol}. Find children via ${ids.bridge}.children. For timing-sensitive actions prefer the same hub as the devices. Read deviceStatus on the child's main / ${ids.calculator} for numbers or ${ids.text} for messages. Replace example IDs, keys and slots.`,
    childDevices: `Use the child's device ID and main component. Use the same slot name (varA..varT, case-sensitive) for the first command argument, bindings, ${ids.sequence} and results (${ids.number}, ${ids.integer}, ${ids.bool}, ${ids.content} or ${ids.notice}). variableKey identifies the child, not a slot.`,
    slotLifecycle: `usage 0 / ${Object.keys(layout).length} and bindings {} mean no slots are bound. Check existing and pending Rules. The first valid write fixes a unique key (^[A-Za-z][A-Za-z0-9_]{0,31}$), output kind and unit. Keep these to edit formulas, templates or inputs. Multiple writers may share a purpose. The last update wins. Use distinct slots for independent results. Never automate releaseSlot.`,
    savedValues: "Draft a restore Rule even for an empty slot. Before reading a saved result compare $.value.varA.state on bindings (Never) to the expected slot key. Read in then only. Missing skips the read. !error codes mean occupied but unusable. Zero and false are valid. Skip this check for the first write. Restoring after restart emits no result or sequence. See bindingCheck and reuseText.",
    howItWorks: `Edge runs once per command. Pass ordered strings then a flat map of inputs. Read arguments with Never. An immediate read after a command can return the previous value. The result arrives before its sequence. For fresh data wait for changes.operand on ${ids.sequence} (Always), even for repeated results. Pass the result as a device operand to the receiver's command. For changed content alone watch the result instead.`,
    triggers: "For repeatable events use two Rules. Only the input event starts the writer. Only the completion sequence starts the reader. In one Rule, completion can retrigger a writer guarded by plain equals. For state transitions in one Rule use changes.equals or changes.greaterThan and a separate completion branch. Give each changes a unique id. To run on any input change, use or with one changes.operand per triggering input. Keep command inputs Never."
  },
  calculator: {
    numberOutput: `${signature("compute")}: mean, add, multiply, min, max use all 2+ numeric map entries with any valid keys. subtract/divide take exactly left and right. Match units for mean, add, min, max and subtract. No unit conversion. ${signature("formula")}: names, numbers, (), + - * /, min/max/mean (2+ arguments), abs(x), clamp(x,low,high) and one final comparison (< <= > >= == !=). Use Rule branches for conditions. With packs=3, size=8 and loose=5, "packs * size + loose" returns 29. Use expression "x" to copy input x or "x - 0.5" to apply an offset in its unit. Comparisons on ${ids.number} yield 1 or 0. Integer commands need ${ids.integer} even for whole values. Use "int(x)" or "int(clamp(mean(a,b,c),0,100))" (round nearest, ties away from zero). Check receiver range (numberToCommand: 0..100). For ${ids.bool} use "bool(x > 5)" with unit "-" and compare to true/false. Selectors wrap the whole expression. Use - for unitless values.`,
    ruleArguments: JSON.stringify(sumArgs),
    bindingCheck: JSON.stringify(bindingCheck(sum)),
    numberToCommand: JSON.stringify(numberToCommand),
    numberToText: JSON.stringify(numberToText)
  },
  text: {
    textOutput: `${signature("renderText")} stores a string on ${ids.content}. ${signature("renderMessage")} stores {title,body} on ${ids.notice}. Both share 20 slots. Choose one format per slot. Use none for placeholders and numeric formulas, or ${operations.join(", ")} for two numbers. Give each slot a nonempty label. ruleFlow shows two Rules. Preview each object separately. The first writes the message. The second passes ${ids.content}.varD directly to speak as arguments[0]. reuseText reads an earlier message from ${caption.slot} with key ${caption.key}.`,
    templateSyntax: 'Use {{name}} for values and {{name:0}} through {{name:3}} for numeric precision. With none, "{{room}} 평균 {{mean(a,b,c):1}}%, 최고 {{max(a,b,c):0}}%" uses the same inputs twice. The template, or title and body together, must use every map entry. Numeric expressions take numbers, input names, parentheses, + - * /, mean/min/max (2+ arguments), abs(x) and clamp(x,low,high). Each allows 256 bytes, 64 tokens and depth 8. No comparisons, int or bool wrappers. Use Rule branches for labels. A missing input or invalid expression stops publication. Only left and right feed {{result}} for operations other than none. In that case include {{result}} or {{result:0}} through {{result:3}} as a separate placeholder. With subtract, "교체까지 {{result:0}}일" and inputs left=180, right=43 give "교체까지 137일".',
    ruleFlow: JSON.stringify(formatRules),
    reuseText: JSON.stringify(reuseText)
  }
};
