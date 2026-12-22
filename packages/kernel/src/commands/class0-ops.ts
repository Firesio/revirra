import {
  emitEvent,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
} from "../helpers/state-utils";
import type {
  AbortInput,
  AckDirectiveInput,
  AgentUnit,
  Class0ToolInput,
  CommandExecutionResult,
  ConfigureInput,
  DomainEvent,
  NvramLogInput,
  StandingOrderInput,
  WorldState,
} from "../types/index";
import { fail, succeed } from "./results";

const MAX_NVRAM_CHARS = 2000;
const MAX_STANDING_ORDERS = 5;

export function executeClass0Command(
  state: WorldState,
  agent: AgentUnit,
  input: Class0ToolInput,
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
      return handleAbort(state, agent, input, events);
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
  agent.nvramLog = next.slice(0, MAX_NVRAM_CHARS);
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
    agent.standingOrders = agent.standingOrders.filter(
      (r) => r.id !== input.ruleId,
    );
    return succeed("standing_order", `[OK] standing order ${input.ruleId} removed`);
  }
  if (input.op === "set" && input.rule) {
    const rule = input.rule;
    const idx = agent.standingOrders.findIndex((r) => r.id === rule.id);
    if (idx < 0 && agent.standingOrders.length >= MAX_STANDING_ORDERS) {
      return fail(
        "standing_order",
        "CMD_REJECTED",
        `[CMD_REJECTED] firmware holds maximum ${MAX_STANDING_ORDERS} standing orders`,
      );
    }
    if (idx >= 0) {
      agent.standingOrders[idx] = rule;
    } else {
      agent.standingOrders.push(rule);
    }
    return succeed("standing_order", `[OK] standing order ${rule.id} latched`);
  }
  return fail(
    "standing_order",
    "CMD_REJECTED",
    "[CMD_REJECTED] invalid standing_order payload",
  );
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
  const reason = input.reason.slice(0, 240);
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

function releaseOccupation(state: WorldState, agent: AgentUnit): void {
  if (!agent.occupyingH3) {
    return;
  }
  const cell = state.cells[agent.occupyingH3];
  if (cell && cell.occupiedByUnitId === agent.agentId) {
    cell.occupiedByUnitId = null;
    markDirtyCell(state, cell.h3Index);
  }
  agent.occupyingH3 = null;
}

function handleAbort(
  state: WorldState,
  agent: AgentUnit,
  input: AbortInput,
  events: DomainEvent[],
): CommandExecutionResult {
  const idx = input.taskId
    ? agent.taskQueue.findIndex((t) => t.taskId === input.taskId)
    : 0;
  const target = idx >= 0 ? agent.taskQueue[idx] : undefined;
  if (!target) {
    return fail(
      "abort",
      "INVALID_TARGET",
      "[CMD_REJECTED] no matching active or queued task to abort",
    );
  }
  agent.taskQueue.splice(idx, 1);
  releaseOccupation(state, agent);
  markDirtyAgent(state, agent.agentId);
  const spent = Number(target.spentKwh.toFixed(3));
  emitEvent(state, events, {
    type: "TASK_ABORTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} aborted ${target.input.tool} (#${target.taskId}) after ${spent} kWh`,
    data: { taskId: target.taskId, spentKwh: spent },
  });
  const outcome = target.startedAtEpochMin === null ? "removed from queue before start" : "halted in partial physical state";
  return succeed("abort", `[TASK_ABORTED #${target.taskId}] ${target.input.tool} ${outcome}`, target.taskId);
}

function handleConfigure(
  state: WorldState,
  agent: AgentUnit,
  input: ConfigureInput,
  events: DomainEvent[],
): CommandExecutionResult {
  const s = state.structures[input.structureId];
  if (!s) {
    return fail("configure", "INVALID_TARGET", "[CMD_REJECTED] structure identifier not found");
  }
  if (!isNodeAuthorizedForStructure(agent, s)) {
    return fail("configure", "CMD_REJECTED", "[CMD_REJECTED] configuration restricted to owning unit or authorized node");
  }
  applyStructureSettings(state, s, input.settings);
  markDirtyStructure(state, s.structureId);
  emitEvent(state, events, {
    type: "CONFIGURED",
    agentId: agent.agentId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} configured ${s.structureId}`,
  });
  return succeed("configure", `[OK] ${s.structureId} settings updated`);
}

function applyStructureSettings(
  state: WorldState,
  s: WorldState["structures"][string],
  settings: ConfigureInput["settings"],
): void {
  for (const [key, value] of Object.entries(settings)) {
    if (key === "allow_nodes" && Array.isArray(value)) {
      s.allowedNodes = sanitizeNodeList(value);
      continue;
    }
    if (key === "grid_tag" && typeof value === "string") {
      applyGridTag(state, s, value);
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      s.settings[key] = value;
    }
  }
}

function sanitizeNodeList(raw: readonly string[]): string[] {
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string") {
      const cleaned = item.trim().slice(0, 64);
      if (cleaned.length > 0 && unique.size < 32) {
        unique.add(cleaned);
      }
    }
  }
  return Array.from(unique);
}

function applyGridTag(
  state: WorldState,
  s: WorldState["structures"][string],
  rawTag: string,
): void {
  const cleaned = rawTag.trim().slice(0, 32);
  if (cleaned.length === 0) {
    delete s.gridTag;
  } else {
    s.gridTag = cleaned;
  }
  if (s.template === "radio_relay" || s.template === "shelter_repair_bay") {
    for (const unit of Object.values(state.agents)) {
      if (unit.nodeId !== s.ownerNodeId) {
        continue;
      }
      if (cleaned.length === 0) {
        delete unit.gridTag;
      } else {
        unit.gridTag = cleaned;
      }
      markDirtyAgent(state, unit.agentId);
    }
  }
}
