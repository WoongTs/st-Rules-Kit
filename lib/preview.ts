// Offline preview of the calculator and text operations in driver/src/variables.lua.
export const keyPattern = /^[A-Za-z][A-Za-z0-9_]*$/;
const token = /\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g;
type Scalar = string | number | boolean;
// Only the static checker can use undefined for an unresolved device operand.
export type Bindings = Map<string, Scalar | undefined>;
type Problem = { code: string; index?: number; key?: string };
type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

export function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

export function bindings(values: unknown): Bindings | string {
  if (!record(values)) return "not_map";
  const result: Bindings = new Map();
  for (const [key, value] of Object.entries(values)) {
    if (!keyPattern.test(key)) return "bad_key";
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return "nonfinite";
    } else if (typeof value !== "string" && typeof value !== "boolean") return "nested_value";
    result.set(key, value);
  }
  return result;
}

// C %.14g uses ties-to-even, unlike Number.toExponential. Check the exact
// midpoint before rounding, then choose fixed/scientific form after rounding.
export function numberText(n: number, places?: number): string {
  if (places !== undefined) {
    if (!Number.isInteger(places) || places < 0 || places > 3 || !Number.isFinite(n)) throw RangeError("format");
    const x = Math.abs(n);
    if (x >= 1e21) return String(BigInt(n)) + (places ? "." + "0".repeat(places) : "");
    // A binary number exactly halfway between two decimal steps is an odd
    // multiple of 2^(-places-1). 5^places is 1 mod 4. Correct JS's upward tie.
    const k = x * (2 ** (places + 1));
    let out = x.toFixed(places);
    if (k % 4 === 1) {
      const digits = String((BigInt(k) * 5n ** BigInt(places) - 1n) / 2n).padStart(places + 1, "0");
      out = places ? digits.slice(0, -places) + "." + digits.slice(-places) : digits;
    }
    return n < 0 && Number(out) !== 0 ? "-" + out : out;
  }
  if (n === 0) return "0";
  const tie = n.toExponential(100).match(/^(-?\d\.\d{12}[02468])50+e/);
  const [rounded, exponent] = n.toExponential(13).split("e");
  const mantissa = tie?.[1] ?? rounded;
  const e = Number(exponent);
  if (e >= -4 && e < 14) return String(Number(mantissa + "e" + exponent));
  return mantissa.replace(/\.?0+$/, "") + "e" + (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");
}

type TemplateNumber = (source: string, values: Bindings, used: Set<string>, index: number) => number;

export function renderTemplates(texts: string[], values: Bindings, slot = false, calculated = false,
  resolve?: (source: string, used: Set<string>, index: number) => number): string[] | Problem {
  const pattern = slot ? /\{\{([^{}]*)\}\}/g : token;
  for (const [index, text] of texts.entries()) {
    if (/\{\{\{|\}\}\}/.test(text) || /\{\{|\}\}/.test(text.replace(pattern, ""))) {
      return { code: "bad_token", index };
    }
  }
  const used = new Set<string>(calculated ? ["left", "right"] : []);
  let problem: Problem | undefined;
  const rendered = texts.map((text, index) => text.replace(pattern, (match, spec: string) => {
    if (problem) return match;
    const [key, places, extra] = spec.split(":", 3);
    if (!key || extra !== undefined || (places !== undefined && !/^[0-3]$/.test(places))) {
      problem = {code:"bad_token", index};
      return match;
    }
    const precision = places === undefined ? undefined : Number(places);
    if (!keyPattern.test(key)) {
      if (!resolve) {
        problem = {code:"bad_token", index};
        return match;
      }
      try {
        return numberText(resolve(key, used, index), precision);
      } catch (error) {
        problem = {code: error instanceof Error ? error.message : "bad_formula", index};
        return match;
      }
    }
    if (!values.has(key)) problem = { code: "unbound", index, key };
    used.add(key);
    const value = values.get(key);
    if (value === undefined) return match;
    if (places !== undefined && typeof value !== "number") problem = { code: "not_number", index, key };
    return typeof value === "number" ? numberText(value, precision) : String(value);
  }));
  if (problem) return problem;
  if (calculated && !used.has("result")) return { code: "unused_result" };
  const index = rendered.findIndex(text => !/[^ \t\r\n\f\v]/.test(text));
  if (index !== -1) return { code: "empty_text", index };
  for (const key of values.keys()) if (!used.has(key)) return { code: "unused_key", key };
  return rendered;
}

export const operations = ["mean", "add", "subtract", "multiply", "divide", "min", "max"] as const;

export function arithmetic(op: string, left: number, right: number): Result<number> {
  if (op === "divide" && right === 0) return fail("divide_by_zero");
  const n = op === "min" ? Math.min(left, right) : op === "max" ? Math.max(left, right) :
    op === "add" ? left + right : op === "subtract" ? left - right :
    op === "multiply" ? left * right : op === "divide" ? left / right : undefined;
  return n === undefined ? fail("unsupported_operation") : Number.isFinite(n) ? { ok: true, value: n } : fail("nonfinite");
}

// Inputs are already numeric. Formula calls preserve their argument order.
export function aggregate(operation: string, numbers: readonly number[]): Result<number> {
  if (numbers.length < 2) return fail("arity");
  let n = numbers[0];
  if (operation === "mean") {
    for (let i = 1; i < numbers.length; i++) n += numbers[i];
    if (Number.isFinite(n)) return {ok:true, value:n / numbers.length};
    // Dividing each term by the count can still overflow at MAX_VALUE.
    const scale = numbers.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    const scaled = numbers.reduce((sum, value) => sum + value / scale, 0);
    return {ok:true, value:(scaled / numbers.length) * scale};
  }
  for (let i = 1; i < numbers.length; i++) {
    const step = arithmetic(operation, n, numbers[i]);
    if (!step.ok) return step;
    n = step.value;
  }
  return {ok:true, value:n};
}

export function calculate(operation: string, raw: unknown): Result<{ numberResult: number }> {
  const values = bindings(raw);
  if (typeof values === "string") return fail(values);
  const ordered = operation === "subtract" || operation === "divide";
  if (ordered && (values.size !== 2 || !values.has("left") || !values.has("right"))) return fail("arity");
  if (values.size < 2) return fail("arity");
  const keys = ordered ? ["left", "right"] : [...values.keys()];
  if (keys.length > 2 && operation !== "min" && operation !== "max") keys.sort();
  const numbers = keys.map(key => values.get(key));
  if (!numbers.every((v): v is number => typeof v === "number")) return fail("not_number");
  const r = aggregate(operation, numbers);
  return r.ok ? {ok:true, value:{numberResult:r.value}} : r;
}

export function compose(operation: string, texts: string[], raw: unknown,
  templateNumber?: TemplateNumber): Result<{textResult:string} | {title:string; body:string}> {
  const values = bindings(raw);
  if (typeof values === "string") return fail(values);
  let display = values;
  if (operation !== "none") {
    if (values.has("result")) return fail("result_collision");
    if (!values.has("left") || !values.has("right")) return fail("arity");
    const r = calculate(operation, { left: values.get("left"), right: values.get("right") });
    if (!r.ok) return r;
    // Only a plain {{result}} placeholder refers to this generated value.
    display = new Map(values).set("result", r.value.numberResult);
  }
  const rendered = renderTemplates(texts, display, true, operation !== "none",
    templateNumber && ((source,used,index)=>templateNumber(source,values,used,index)));
  if (!Array.isArray(rendered)) return fail(rendered.code);
  return { ok: true, value: texts.length === 1 ? { textResult: rendered[0] } : { title: rendered[0], body: rendered[1] } };
}
