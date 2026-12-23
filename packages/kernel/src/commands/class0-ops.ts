import {
  emitEvent,
  markDirtyAgent,
} from "../helpers/state-utils";
import type {
  AckDirectiveInput,
  AgentUnit,
  CatalogueData,
  Class0ToolInput,
  CommandExecutionResult,
  DomainEvent,
  NvramLogInput,
  StandingOrderInput,
  StandingOrderRule,
  WorldState,
} from "../types/index";
import { handleAbort } from "./abort";
import { handleConfigure } from "./configure";
import { fail, succeed } from "./results";
import { formatStandingRule } from "./standing-rule";

const MAX_NVRAM_CHARS = 2000;
/** As much as the published schema accepts. */
const MAX_ACK_REASON_CHARS = 400;
const MAX_STANDING_ORDERS = 5;

export function executeClass0Command(
  state: WorldState,
  agent: AgentUnit,
  input: Class0ToolInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): CommandExecutionResult {
  switch (input.tool) {
    case "nvram_log":
      return handleNvramLog(state, agent, input, events);
    case "standing_order":
      return handleStandingOrder(state, agent, input);
    case "ack_directive":
      return handleAckDirective(state, agent, input, events);
    case "abort":
      return handleAbort(state, agent, input, catalogue, events);
    case "configure":
      return handleConfigure(state, agent, input, events);
  }
}

function handleNvramLog(
  state: WorldState,
  agent: AgentUnit,
  input: NvramLogInput,
  events: DomainEvent[],
): CommandExecutionResult {
  const next =
    input.mode === "append" && agent.nvramLog.length > 0
      ? `${agent.nvramLog}\n${input.content}`
      : input.content;
  if (next.length > MAX_NVRAM_CHARS) {
    return fail("nvram_log", "CMD_REJECTED", `[CMD_REJECTED] that would make ${String(next.length)} characters and the notebook holds ${String(MAX_NVRAM_CHARS)}: nothing was changed, write a shorter version with op replace`);
  }
  agent.nvramLog = next;
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "NVRAM_UPDATED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} updated NVRAM buffer (${agent.nvramLog.length} chars)`,
  });
  return succeed(
    "nvram_log",
    `[OK] NVRAM written (${agent.nvramLog.length}/${MAX_NVRAM_CHARS} chars)`,
  );
}

function handleStandingOrder(
  state: WorldState,
  agent: AgentUnit,
  input: StandingOrderInput,
): CommandExecutionResult {
  markDirtyAgent(state, agent.agentId);
  if (input.op === "clear") {
    agent.standingOrders = [];
    return succeed("standing_order", "[OK] standing orders cleared");
  }
  if (input.op === "remove" && input.ruleId) {
    if (!agent.standingOrders.some((r) => r.id === input.ruleId)) {
      return fail("standing_order", "INVALID_TARGET", `[CMD_REJECTED] no standing order ${input.ruleId}. In use: ${agent.standingOrders.map((r) => r.id).join(", ") || "none"}`);
    }
    agent.standingOrders = agent.standingOrders.filter(
      (r) => r.id !== input.ruleId,
    );
    return succeed("standing_order", `[OK] standing order ${input.ruleId} removed`);
  }
  if (input.op === "set" && input.rule) {
    return latchRule(state, agent, input.rule);
  }
  return fail("standing_order", "CMD_REJECTED", "[CMD_REJECTED] invalid standing_order payload");
}

/** One rule per slot: a new one takes the place of the old. */
function latchRule(state: WorldState, agent: AgentUnit, rule: StandingOrderRule): CommandExecutionResult {
  const missing = rule.actions.find((a) => a.target?.startsWith("str_") && !state.structures[a.target]);
  if (missing) {
    return fail("standing_order", "INVALID_TARGET", `[CMD_REJECTED] no structure ${missing.target ?? ""}`);
  }
  const before = agent.standingOrders.find((r) => r.id === rule.id);
  if (!before && agent.standingOrders.length >= MAX_STANDING_ORDERS) {
    return fail("standing_order", "CMD_REJECTED", `[CMD_REJECTED] firmware holds maximum ${String(MAX_STANDING_ORDERS)} standing orders`);
  }
  agent.standingOrders = [...agent.standingOrders.filter((r) => r !== before), rule].sort((a, b) => a.id.localeCompare(b.id));
  delete agent.standingOrderFiredAtMin[rule.id];
  return succeed("standing_order", `[OK] latched ${formatStandingRule(rule)}${before ? ` · it replaces ${formatStandingRule(before)}` : ""}`);
}

function handleAckDirective(
  state: WorldState,
  agent: AgentUnit,
  input: AckDirectiveInput,
  events: DomainEvent[],
): CommandExecutionResult {
  const dir = agent.directives.find((d) => d.directiveId === input.directiveId);
  if (!dir) {
    return fail(
      "ack_directive",
      "INVALID_TARGET",
      `[CMD_REJECTED] directive ${input.directiveId} not in buffer`,
    );
  }
  const reason = input.reason.slice(0, MAX_ACK_REASON_CHARS);
  dir.acknowledged = {
    status: input.status,
    reason,
    epochMin: state.clock.epochMin,
  };
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "DIRECTIVE_ACKED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${input.status} directive ${dir.directiveId}: ${reason}`,
    data: { directiveId: dir.directiveId, status: input.status, reason },
  });
  return succeed(
    "ack_directive",
    `[OK] directive ${dir.directiveId} acknowledged (${input.status})`,
  );
}
