/** When the owner was last here, and what to call the time since. Kept in the browser, so it never leaves the machine. */

import * as z from "zod/mini";

/** Away for less than this is a look out of the window, not a return. */
const AWAY_MS = 30 * 60_000;
/** World minutes that pass in one real minute. */
const WORLD_PACE = 12;

const visitSchema = z.object({
  nodeId: z.string(),
  /** World minute and clock time at which the page was last looked at. */
  seenMin: z.number(),
  seenMs: z.number(),
  /** Where the visit before this one ended; missing on the first. It stays the same when the page is loaded again. */
  sinceMin: z.optional(z.number()),
  awayMs: z.optional(z.number()),
});

export type Visit = z.infer<typeof visitSchema>;

export function parseVisit(raw: string | null): Visit | null {
  try { return z.safeParse(visitSchema, JSON.parse(raw ?? "null")).data ?? null; } catch { return null; }
}

/** Somebody else's visit, on a shared browser, says nothing about this owner. */
export function isBack(stored: Visit | null, nodeId: string, nowMs: number): boolean {
  return stored?.nodeId !== nodeId || nowMs - stored.seenMs >= AWAY_MS;
}

export function nextVisit(stored: Visit | null, nodeId: string, epochMin: number, nowMs: number): Visit {
  const seen = { nodeId, seenMin: epochMin, seenMs: nowMs };
  if (stored?.nodeId !== nodeId) return seen;
  return isBack(stored, nodeId, nowMs) ? { ...seen, sinceMin: stored.seenMin, awayMs: nowMs - stored.seenMs } : { ...stored, ...seen };
}

function count(n: number, unit: string): string {
  return `${String(n)} ${unit}${n === 1 ? "" : "s"}`;
}

/** `almost 5 hours`, `more than 2 days`: as somebody would say it. */
export function roughSpan(minutes: number): string {
  if (minutes < 90) return count(Math.max(1, Math.round(minutes)), "minute");
  const isDays = minutes >= 48 * 60;
  const exact = minutes / (isDays ? 1440 : 60); const unit = isDays ? "day" : "hour";
  const whole = Math.floor(exact); const rest = exact - whole;
  if (rest < 0.1) return count(whole, unit);
  return rest >= 0.7 ? `almost ${count(whole + 1, unit)}` : `more than ${count(whole, unit)}`;
}

/** World minutes ahead, as real time. */
export function realWait(worldMin: number): string {
  return roughSpan(worldMin / WORLD_PACE);
}

export function awayWords(awayMs: number | undefined, worldMin: number | undefined): string {
  if (awayMs === undefined || worldMin === undefined) return "What stands out since they landed.";
  return `You were away ${roughSpan(awayMs / 60_000)}. Down there it was ${roughSpan(worldMin)}.`;
}
