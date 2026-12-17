import { aggregate, arithmetic, bindings, type Bindings } from "./preview.ts";

// An absent measure is a scalar. A device may have only partial metadata.
export type Measure = { quantity?: string; unit?: string };
export type Measures = ReadonlyMap<string, Measure>;
type Term = { n: number; measure?: Measure };
export function units(operation: string, a?: Measure, b?: Measure, warn?: (code:string)=>void): Measure | undefined {
  if (!a && !b) return undefined;
  if (operation === "multiply" && (!a || !b)) return a ?? b;
  if (operation === "divide" && !b) return a;
  if (!a || !b) {
    if (operation !== "add" && operation !== "subtract") {
      warn?.("untyped_constant");
      return {};
    }
    warn?.("assumed_constant_unit");
    return a ?? b;
  }
  if (operation === "multiply") {
    warn?.("unverified_product_unit");
    return {};
  }
  if (a.quantity && b.quantity && a.quantity !== b.quantity) warn?.("quantity_mismatch");
  if (a.unit && b.unit && a.unit !== b.unit) warn?.("unit_mismatch");
  if (operation === "divide") return undefined;
  const quantity = a.quantity ?? b.quantity, unit = a.unit ?? b.unit;
  if (operation === "subtract" && unit === "%" && quantity && /humidity/i.test(quantity)) {
    return { quantity: "humidityDifference", unit: "%p" };
  }
  return { quantity, unit };
}

// Compare every measurement, including those after a constant or a partial unit.
export function commonMeasure(inputs: readonly (Measure | undefined)[], warn?: (code:string)=>void) {
  return inputs.reduce((measure, next) => units("add", measure, next, warn));
}

const ops = new Map([["+", "add"], ["-", "subtract"], ["*", "multiply"], ["/", "divide"]]);
const cmp = new Map<string, (a:number,b:number)=>boolean>([
  ["<", (a,b)=>a<b], ["<=", (a,b)=>a<=b], [">", (a,b)=>a>b], [">=",(a,b)=>a>=b],
  ["==",(a,b)=>a===b], ["!=",(a,b)=>a!==b]
]);

// Same restricted grammar and precedence as driver/src/formula.lua. Preview also
// checks quantity/units on the expression tree, before sending numeric values.
function run(source: string, values: Bindings, used: Set<string>, numericOnly: boolean,
  facts?: Measures, warn?: (code:string)=>void) {
  const invalid = (): never => { throw Error("bad_formula"); };
  if (!/^[\x09-\x0d\x20-\x7e]{1,256}$/.test(source)) invalid();
  const tokens = source.match(/[A-Za-z][A-Za-z0-9_]*|\d+\.\d+|\d+|<=|>=|==|!=|\S/g) ?? [];
  if (tokens.length > 64) invalid();
  let i = 0;
  // Finish syntax validation before looking up operands, just like the Edge cache.
  type Read = () => Term;
  function call(name: string, depth: number): Read {
    const args: Read[] = [];
    do {
      i++; // opening parenthesis or comma
      args.push(expr(1, depth+1));
    } while (tokens[i] === ",");
    if (tokens[i++] !== ")") return invalid();
    if (name === "abs") {
      if (args.length !== 1) return invalid();
      return () => {
        const x = args[0]();
        return {n:Math.abs(x.n), measure:x.measure};
      };
    }
    if (name === "clamp") {
      if (args.length !== 3) return invalid();
    } else if (!["min","max","mean"].includes(name) || args.length < 2) return invalid();
    return () => {
      const terms = args.map(read => read());
      const measure = commonMeasure(terms.map(term => term.measure), warn);
      const numbers = terms.map(term => term.n);
      if (name === "clamp") {
        const [value, low, high] = numbers;
        if (low > high) return invalid();
        return {n:Math.max(low, Math.min(value, high)), measure};
      }
      const result = aggregate(name, numbers);
      if (!result.ok) throw Error(result.error);
      return {n:result.value, measure};
    };
  }
  function expr(min: number, depth: number): Read {
    if (depth > 8 || i >= tokens.length) invalid();
    const t = tokens[i++];
    let a: Read;
    if (t === "(") {
      a = expr(1, depth+1);
      if (tokens[i++] !== ")") invalid();
    } else if (t === "-") {
      const inner = expr(3, depth+1);
      a = () => {
        const x = inner();
        return { n: -x.n, measure: x.measure };
      };
    } else if (/^[0-9]/.test(t)) a = () => ({ n: Number(t) });
    else if (/^[A-Za-z]/.test(t) && tokens[i] === "(") a = call(t, depth);
    else if (/^[A-Za-z]/.test(t)) {
      a = () => {
        const n = values.get(t);
        if (n === undefined) throw Error("unbound");
        if (typeof n !== "number") throw Error("not_number");
        used.add(t);
        return { n, measure: facts?.get(t) };
      };
    } else return invalid();
    while (ops.has(tokens[i])) {
      const op = ops.get(tokens[i])!;
      const precedence = op === "multiply" || op === "divide" ? 2 : 1;
      if (precedence < min) break;
      i++;
      const left = a, right = expr(precedence + 1, depth+1);
      a = () => {
        const x = left(), y = right();
        const result = arithmetic(op, x.n, y.n);
        if (!result.ok) throw Error(result.error);
        return { n: result.value, measure: units(op,x.measure,y.measure,warn) };
      };
    }
    return a;
  }
  const left = expr(1,0);
  const test = cmp.get(tokens[i]);
  if (test && numericOnly) invalid();
  if (test) i++;
  const right = test && expr(1,0);
  if (i !== tokens.length) invalid();
  const a = left();
  let flag: boolean | undefined;
  if (test && right) {
    const b = right();
    if (a.measure && b.measure) units("compare",a.measure,b.measure,warn);
    flag = test(a.n,b.n);
  }
  return {number: a.n, flag, unit: test || !a.measure ? "-" : a.measure.unit};
}

// A text command checks all references together, including the title and body.
export function templateNumber(source:string, values:Bindings, used:Set<string>,
  facts?: Measures, warn?: (code:string)=>void) {
  return run(source, values, used, true, facts, warn).number;
}

export function formula(source: string, raw: unknown, facts?: Measures, outputUnit?: string,
  warn?: (code:string)=>void) {
  const values = bindings(raw);
  if (typeof values === "string") throw Error(values);
  const used = new Set<string>();
  const {number, flag, unit} = run(source, values, used, false, facts, warn);
  if (used.size !== values.size) throw Error("unused_key");
  if (facts && unit && unit !== outputUnit) warn?.("unit_mismatch");
  return flag === undefined ? { numberResult: number } : { booleanResult: flag };
}
