/** MCP `standing_order` arguments -> a kernel command, or the reply to send back instead. */

import {
  STANDING_ACTION_FORMS,
  STANDING_CONDITION_FORMS,
  formatStandingRule,
  parseStandingRule,
  type StandingOrderRule,
  type ToolCallInput,
} from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readString, readStringArray } from "../util.ts";

export function standingOrderCall(
  args: JsonRecord,
  rules: readonly StandingOrderRule[],
): ToolCallInput | { readonly reply: string } {
  const op = readString(args, "op");
  const id = readString(args, "id");
  if (op === "list") {
    const table = rules.length > 0 ? rules.map(formatStandingRule).join("\n") : "no standing orders latched";
    return { reply: `[CMD_DONE] standing_orders=${String(rules.length)}\n${table}` };
  }
  if (op === "remove") {
    return id ? { tool: "standing_order", op, ruleId: id } : { reply: "[CMD_REJECTED] remove needs the rule id" };
  }
  if (op !== "set") {
    return { reply: "[CMD_REJECTED] standing_order op must be set, remove or list" };
  }
  const condition = readString(args, "condition");
  if (condition === undefined) {
    return { reply: `[CMD_REJECTED] set needs condition (${STANDING_CONDITION_FORMS}) and actions (${STANDING_ACTION_FORMS})` };
  }
  const parsed = parseStandingRule(id ?? "1", condition, readStringArray(args, "actions") ?? []);
  return parsed.ok
    ? { tool: "standing_order", op, rule: parsed.rule }
    : { reply: `[CMD_REJECTED] ${parsed.reason}` };
}
