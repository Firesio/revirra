/** MCP `standing_order` arguments -> a kernel command, or the reply to send back instead. */

import {
  STANDING_ACTION_FORMS,
  STANDING_CONDITION_FORMS,
  formatStandingRule,
  parseStandingRule,
  type AgentUnit,
  type StandingOrderRule,
  type ToolCallInput,
} from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readString, readStringArray } from "../util.ts";
import { isGroundCell } from "./earth-grid.ts";
import { isDrivable } from "./ground-loader.ts";

/** Why the firmware could never drive there; it plans one drive at a time. */
function findUnreachable(rule: StandingOrderRule, unit: AgentUnit): string | null {
  for (const { tool, target = "" } of rule.actions) {
    if (tool !== "navigate" || target === "nearest_shelter" || target.startsWith("str_")) continue;
    if (!isGroundCell(target)) return `${target} is not an H3 resolution 7 cell`;
    if (!isDrivable(unit.h3Index, target)) return `${target} is more than one drive of about 60 km away`;
  }
  return null;
}

export function standingOrderCall(args: JsonRecord, unit: AgentUnit): ToolCallInput | { readonly reply: string } {
  const op = readString(args, "op");
  const id = readString(args, "id");
  if (op === "list") {
    const table = unit.standingOrders.length > 0 ? unit.standingOrders.map(formatStandingRule).join("\n") : "no standing orders latched";
    return { reply: `[CMD_DONE] ${table}` };
  }
  if (id === undefined) return { reply: "[CMD_REJECTED] id is missing: say which slot, 1 to 5" };
  if (op === "remove") return { tool: "standing_order", op, ruleId: id };
  const condition = readString(args, "condition");
  if (condition === undefined) {
    return { reply: `[CMD_REJECTED] set needs condition (${STANDING_CONDITION_FORMS}) and actions (${STANDING_ACTION_FORMS})` };
  }
  const parsed = parseStandingRule(id, condition, readStringArray(args, "actions") ?? []);
  if (!parsed.ok) return { reply: `[CMD_REJECTED] ${parsed.reason}` };
  const unreachable = findUnreachable(parsed.rule, unit);
  return unreachable ? { reply: `[CMD_REJECTED] ${unreachable}` } : { tool: "standing_order", op: "set", rule: parsed.rule };
}
