import type { VariableReport, VariableSource } from "./check.ts";

// Evidence comes from the caller. Never infer the unit from a label or a
// timestamp from the current clock. An optional sample must agree with type.
export type SourceFact = Pick<VariableSource, "deviceId" | "component" | "capability" | "attribute"> & {
  type: "number" | "string" | "boolean";
  quantity?: string;
  unit?: string;
  value?: unknown;
  online?: boolean;
  stale?: boolean;
};

function present(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && !/^(unknown|\?)$/i.test(value.trim());
}

export function sourceMeasure(fact: SourceFact) {
  return { quantity: present(fact.quantity) ? fact.quantity : undefined,
    unit: present(fact.unit) ? fact.unit : undefined };
}

function sameSource(source: VariableSource, fact: SourceFact) {
  return fact.deviceId === source.deviceId && fact.component === source.component &&
    fact.capability === source.capability && fact.attribute === source.attribute;
}

// ready covers authoring metadata only. It is neither live verification nor permission to execute.
export function checkVariableAuthoring(
  report: VariableReport, facts: readonly SourceFact[], options: { requiresCurrentReading?: boolean } = {}
) {
  const holds = [...report.errors];
  const warnings: VariableReport["errors"] = [];
  const means = new Map<string, (SourceFact | undefined)[]>();
  for (const source of report.sources) {
    const { path } = source;
    warnings.push({ code: "last_reported", path });
    if (options.requiresCurrentReading) holds.push({ code: "measurement_time_unverified", path });
    const matches = facts.filter(fact => sameSource(source, fact));
    const fact = matches.length === 1 ? matches[0] : undefined;
    if (source.command === "compute") {
      const invocation = path.slice(0, path.lastIndexOf(".arguments["));
      const group = means.get(invocation) ?? [];
      group.push(fact);
      means.set(invocation, group);
    }
    if (!fact) {
      holds.push({ code: matches.length ? "ambiguous_source" : "unknown_source", path });
      continue;
    }
    if (fact.online === false) warnings.push({ code: "offline", path });
    if (fact.stale) warnings.push({ code: "stale", path });
    if (!["number", "string", "boolean"].includes(fact.type) ||
        (Object.hasOwn(fact, "value") && (typeof fact.value !== fact.type ||
          (fact.type === "number" && !Number.isFinite(fact.value))))) {
      holds.push({ code: "unverified_type", path });
    } else if (source.command === "compute" && fact.type !== "number") {
      holds.push({ code: "not_number", path });
    } else if (fact.type === "number" && (!present(fact.quantity) || !present(fact.unit))) {
      warnings.push({ code: "missing_quantity_or_unit", path });
    }
  }
  for (const [path, group] of means) {
    // No device inputs means a pure arithmetic mean of two literal numbers.
    if (report.errors.some(issue => issue.path.startsWith(path + "."))) continue;
    if (group.length === 1) {
      warnings.push({ code: "untyped_constant", path });
      continue;
    }
    const [a, b] = group;
    if (!a || !b || a.type !== "number" || b.type !== "number") continue;
    if (a === b) warnings.push({ code: "same_source", path });
    if (a.quantity !== b.quantity) warnings.push({ code: "quantity_mismatch", path });
    if (a.unit !== b.unit) warnings.push({ code: "unit_mismatch", path });
  }
  return { ready: report.matched > 0 && holds.length === 0, holds, warnings };
}
