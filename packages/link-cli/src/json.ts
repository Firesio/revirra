/** Tiny, cast-free helpers for narrowing untrusted JSON (wire frames, provider replies). */

export type JsonRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns `undefined` instead of throwing when `text` is not valid JSON. */
export function parseJson(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

export function readString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function readNumber(record: JsonRecord, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readArray(record: JsonRecord, key: string): unknown[] | undefined {
  const value = record[key];
  return Array.isArray(value) ? value : undefined;
}

export function readRecord(record: JsonRecord, key: string): JsonRecord | undefined {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

/** Narrows an unknown array to strings; returns `undefined` if any item is not a string. */
export function toStringArray(items: unknown[]): string[] | undefined {
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") {
      return undefined;
    }
    out.push(item);
  }
  return out;
}
