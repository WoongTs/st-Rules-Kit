import { keyPattern, record, type Bindings } from "./preview.ts";

const deviceKeys = new Set(["devices", "component", "capability", "attribute", "trigger"]);

export interface VariableSource {
  path: string;
  command: string;
  key: string;
  deviceId: string;
  component: string;
  capability: string;
  attribute: string;
}

export interface VariableReport {
  matched: number;
  errors: { code: string; path: string; key?: string }[];
  sources: VariableSource[];
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function readOperands(mapArg: unknown, mapPathBase: string, command: string, report: VariableReport) {
  const issue = (code: string, path: string) => { report.errors.push({code,path}); };
  if (!record(mapArg) || Object.keys(mapArg).length !== 1 || !record(mapArg.map)) {
    return issue("not_map", mapPathBase);
  }
  const mapPath = mapPathBase + ".map";
  const values: Bindings = new Map();
  for (const [key, operand] of Object.entries(mapArg.map)) {
    if (!keyPattern.test(key)) return issue("bad_key", mapPath + "[" + JSON.stringify(key) + "]");
    const at = mapPath + "." + key;
    if (!record(operand) || Object.keys(operand).length !== 1) return issue("bad_operand", at);
    const [[kind, value]] = Object.entries(operand);
    const field = at + "." + kind;
    if (kind === "device") {
      if (!record(value)) return issue("bad_device", field);
      const extra = Object.keys(value).find(name => !deviceKeys.has(name));
      if (extra !== undefined) {
        const suffix = keyPattern.test(extra) ? "." + extra : "[" + JSON.stringify(extra) + "]";
        return issue("unsupported_device_field", field + suffix);
      }
      const { devices, component, capability, attribute, trigger } = value;
      if (!Array.isArray(devices) || devices.length !== 1 || !text(devices[0])) return issue("bad_device", field + ".devices");
      if (!text(component)) return issue("bad_device", field + ".component");
      if (!text(capability)) return issue("bad_device", field + ".capability");
      if (!text(attribute)) return issue("bad_device", field + ".attribute");
      if (trigger !== "Never") return issue("bad_trigger", field + ".trigger");
      report.sources.push({ path: field, command, key, deviceId: devices[0], component, capability, attribute });
      values.set(key, undefined);
    } else if (kind === "decimal" || kind === "integer") {
      if (typeof value !== "number") return issue("bad_literal", field);
      if (!Number.isFinite(value)) return issue("nonfinite", field);
      if (kind === "integer" && !Number.isInteger(value)) return issue("bad_literal", field);
      values.set(key, value);
    } else if (kind === "string" || kind === "boolean") {
      if ((typeof value !== "string" && typeof value !== "boolean") || typeof value !== kind) {
        return issue("bad_literal", field);
      }
      values.set(key, value);
    } else {
      return issue(kind === "map" || kind === "array" ? "nested_value" : "bad_operand", at);
    }
  }
  return values;
}
