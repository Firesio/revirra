/** Holds call arguments to the schema published for the tool, and says exactly what is wrong. */

import type { JsonRecord } from "../cf-types.ts";
import { isRecord, readNumber, readString, readStringArray } from "../util.ts";

const nested = (path: string, key: string): string => (path ? `${path}.${key}` : key);

function checkNumber(path: string, value: unknown, schema: JsonRecord): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return `${path} must be a number`;
  if (schema["type"] === "integer" && !Number.isInteger(value)) return `${path} must be a whole number`;
  const min = readNumber(schema, "minimum");
  const above = readNumber(schema, "exclusiveMinimum");
  const max = readNumber(schema, "maximum");
  if (above !== undefined && value <= above) return `${path} must be more than ${String(above)}`;
  if (min !== undefined && value < min) return `${path} must be at least ${String(min)}`;
  return max !== undefined && value > max ? `${path} must be at most ${String(max)}` : null;
}

function checkString(path: string, value: unknown, schema: JsonRecord): string | null {
  if (typeof value !== "string") return `${path} must be text`;
  const choices = readStringArray(schema, "enum");
  if (choices && !choices.includes(value)) return `${path} must be one of ${choices.join(", ")}`;
  const min = readNumber(schema, "minLength") ?? 0;
  const max = readNumber(schema, "maxLength");
  if (value.trim().length < min) return min === 1 ? `${path} is empty` : `${path} needs at least ${String(min)} characters`;
  return max !== undefined && value.length > max ? `${path} has ${String(value.length)} characters, at most ${String(max)} fit` : null;
}

function checkArray(path: string, value: unknown, schema: JsonRecord): string | null {
  if (!Array.isArray(value)) return `${path} must be a list`;
  const max = readNumber(schema, "maxItems");
  if (max !== undefined && value.length > max) return `${path} has ${String(value.length)} entries, at most ${String(max)} fit`;
  const items = isRecord(schema["items"]) ? schema["items"] : {};
  return firstFault(value.map((item: unknown, i) => () => checkValue(`${path}[${String(i)}]`, item, items)));
}

function checkObject(path: string, value: unknown, schema: JsonRecord): string | null {
  if (!isRecord(value)) return `${path || "arguments"} must be an object`;
  const known = isRecord(schema["properties"]) ? schema["properties"] : {};
  const missing = (readStringArray(schema, "required") ?? []).find((key) => value[key] === undefined);
  if (missing) return `${nested(path, missing)} is missing`;
  const unknown = Object.keys(value).find((key) => !(key in known));
  if (unknown !== undefined) {
    const names = Object.keys(known).join(", ");
    return `there is no ${nested(path, unknown).slice(0, 60)}. ${names ? `Known: ${names}` : "Nothing can be set here"}`;
  }
  return firstFault(Object.entries(value).map(([key, item]) => () => {
    const rule = known[key];
    return item === undefined || !isRecord(rule) ? null : checkValue(nested(path, key), item, rule);
  }));
}

function firstFault(checks: readonly (() => string | null)[]): string | null {
  for (const check of checks) {
    const fault = check();
    if (fault) return fault;
  }
  return null;
}

function checkValue(path: string, value: unknown, schema: JsonRecord): string | null {
  switch (readString(schema, "type")) {
    case "object": return checkObject(path, value, schema);
    case "array": return checkArray(path, value, schema);
    case "string": return checkString(path, value, schema);
    case "number":
    case "integer": return checkNumber(path, value, schema);
    case "boolean": return typeof value === "boolean" ? null : `${path} must be true or false`;
    default: return null;
  }
}

/** Null when the arguments fit the schema. */
export function findArgumentFault(args: JsonRecord, schema: JsonRecord): string | null {
  return checkObject("", args, schema);
}
