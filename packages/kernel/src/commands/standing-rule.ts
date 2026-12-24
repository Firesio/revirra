/**
 * The one text grammar for firmware standing orders. Anything outside it is refused:
 * firmware runs unattended, so a guessed meaning is worse than an error.
 */

import { ALL_MATERIALS, WEATHER_EVENT_KINDS } from "../types/index";
import type { StandingOrderAction, StandingOrderRule } from "../types/index";

export type StandingRuleParse =
  | { readonly ok: true; readonly rule: StandingOrderRule }
  | { readonly ok: false; readonly reason: string };

export const STANDING_CONDITION_FORMS =
  "battery_pct < N | cargo_pct >= N | hull_pct < N | weather == <event> | uplink_lost == true";
export const STANDING_ACTION_FORMS =
  "navigate(<h3 cell | structure id | nearest_shelter>) | service(self, recharge|repair|wash) | standby(sealed|normal) | cargo(deposit, <material|all>)";

type Trigger = Pick<StandingOrderRule, "condition" | "threshold" | "weatherKind">;

const THRESHOLD_FORMS = [
  { pattern: /^battery_pct<(\d{1,3})$/, condition: "battery_below" },
  { pattern: /^cargo_pct>=(\d{1,3})$/, condition: "cargo_pct_gte" },
  { pattern: /^hull_pct<(\d{1,3})$/, condition: "hull_below" },
] as const;

export function parseStandingRule(id: string, condition: string, actions: readonly string[]): StandingRuleParse {
  const trigger = parseTrigger(compact(condition));
  if (!trigger) {
    return { ok: false, reason: `unrecognised condition "${condition}" — use ${STANDING_CONDITION_FORMS}` };
  }
  if (actions.length === 0) {
    return { ok: false, reason: `no actions given — use ${STANDING_ACTION_FORMS}` };
  }
  const parsed: StandingOrderAction[] = [];
  for (const text of actions) {
    const action = parseAction(compact(text));
    if (!action) {
      return { ok: false, reason: `unrecognised action "${text}" — use ${STANDING_ACTION_FORMS}` };
    }
    parsed.push(action);
  }
  return { ok: true, rule: { id, ...trigger, actions: parsed } };
}

export function formatStandingRule(rule: StandingOrderRule): string {
  return `${rule.id}: when ${formatTrigger(rule)} -> ${rule.actions.map(formatAction).join("; ")}`;
}

function compact(text: string): string {
  return text.toLowerCase().replace(/["'\s]/g, "");
}

function parseTrigger(text: string): Trigger | null {
  for (const form of THRESHOLD_FORMS) {
    const value = form.pattern.exec(text)?.[1];
    if (value !== undefined) {
      return { condition: form.condition, threshold: Number(value) };
    }
  }
  if (text === "uplink_lost" || text === "uplink_lost==true") {
    return { condition: "uplink_lost" };
  }
  const weatherKind = WEATHER_EVENT_KINDS.find((kind) => text === `weather==${kind}`);
  return weatherKind ? { condition: "weather_is", weatherKind } : null;
}

function parseAction(text: string): StandingOrderAction | null {
  const target = /^navigate\((?:h3:)?(nearest_shelter|[0-9a-f]{15}|str_\d+)\)$/.exec(text)?.[1];
  if (target !== undefined) {
    return { tool: "navigate", target };
  }
  const service = (["recharge", "repair", "wash"] as const).find((action) => text === `service(self,${action})`);
  if (service) return { tool: "service", target: "self", action: service };
  if (text === "standby(sealed)" || text === "standby(normal)") {
    return { tool: "standby", mode: text.includes("sealed") ? "sealed" : "normal" };
  }
  const item = /^cargo\(deposit,([a-z_]+)\)$/.exec(text)?.[1];
  const material = item === "all" ? "all" : ALL_MATERIALS.find((m) => m === item);
  return material ? { tool: "cargo", item: material } : null;
}

function formatTrigger(rule: StandingOrderRule): string {
  switch (rule.condition) {
    case "battery_below":
      return `battery_pct < ${String(rule.threshold)}`;
    case "cargo_pct_gte":
      return `cargo_pct >= ${String(rule.threshold)}`;
    case "hull_below":
      return `hull_pct < ${String(rule.threshold)}`;
    case "uplink_lost":
      return "uplink_lost == true";
    case "weather_is":
      return `weather == ${rule.weatherKind ?? "unknown"}`;
  }
}

function formatAction(action: StandingOrderAction): string {
  switch (action.tool) {
    case "navigate":
      return `navigate(${action.target ?? ""})`;
    case "service":
      return `service(self, ${action.action ?? "recharge"})`;
    case "standby":
      return `standby(${action.mode ?? "sealed"})`;
    case "cargo":
      return `cargo(deposit, ${action.item ?? "all"})`;
  }
}
