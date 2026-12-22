import {
  DEFAULT_GUARD_PIPELINE,
  getToolMeta,
  runGuardPipeline,
} from "../guards/index";
import { emitEvent } from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  Class0ToolInput,
  Class1ToolInput,
  CommandExecutionResult,
  DiegeticFault,
  DomainEvent,
  KernelPorts,
  ToolCallInput,
  WorldState,
} from "../types/index";
import { CLASS_0_TOOLS, CLASS_1_TOOLS } from "../types/index";
import { executeClass0Command } from "./class0-ops";
import { executeClass1Command } from "./class1-sensors-rf";
import { enqueueClass2Command } from "./class2-enqueue";

export * from "./class0-ops";
export * from "./class1-sensors-rf";
export * from "./class2-enqueue";
export * from "./task-exec-core";
export * from "./task-exec-build";
export * from "./task-exec-service";
export * from "./task-exec-engage";
export * from "./task-exec-escrow";
export * from "./rf-share";

function isClass0(c: ToolCallInput): c is Class0ToolInput {
  return CLASS_0_TOOLS.some((t) => t === c.tool);
}

function isClass1(c: ToolCallInput): c is Class1ToolInput {
  return CLASS_1_TOOLS.some((t) => t === c.tool);
}

export interface CommandBatchContext {
  readonly catalogue: CatalogueData;
  readonly nowMs: number;
  readonly events: DomainEvent[];
  readonly ports?: KernelPorts;
}

export function executeCommandBatch(
  state: WorldState,
  agent: AgentUnit,
  toolCalls: readonly ToolCallInput[],
  bc: CommandBatchContext,
): CommandExecutionResult[] {
  const results: CommandExecutionResult[] = [];
  let replacedUnstarted = false;
  for (const command of toolCalls) {
    const meta = getToolMeta(command.tool);
    const fault = runGuardPipeline(
      { state, agent, command, catalogue: bc.catalogue, meta },
      DEFAULT_GUARD_PIPELINE,
    );
    if (fault !== null) {
      results.push(recordRejection(state, agent, command, fault, bc.events));
      continue;
    }
    const res = dispatchValidatedCommand(state, agent, command, bc, !replacedUnstarted);
    if (meta.executionClass === 2 && res.ok) {
      replacedUnstarted = true;
    }
    results.push(res);
  }
  return results;
}

function recordRejection(
  state: WorldState,
  agent: AgentUnit,
  command: ToolCallInput,
  fault: DiegeticFault,
  events: DomainEvent[],
): CommandExecutionResult {
  emitEvent(state, events, {
    type: "COMMAND_REJECTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${command.tool} rejected: ${fault.message}`,
    data: { code: fault.code },
  });
  return { tool: command.tool, ok: false, fault };
}

function dispatchValidatedCommand(
  state: WorldState,
  agent: AgentUnit,
  command: ToolCallInput,
  bc: CommandBatchContext,
  replaceUnstarted: boolean,
): CommandExecutionResult {
  if (isClass0(command)) {
    return executeClass0Command(state, agent, command, bc.events);
  }
  if (isClass1(command)) {
    return executeClass1Command(state, agent, command, bc.catalogue, bc.nowMs, bc.events, bc.ports);
  }
  const subsystem = getToolMeta(command.tool).subsystem ?? "manipulator";
  return enqueueClass2Command(state, agent, command, subsystem, bc.catalogue, bc.events, replaceUnstarted);
}
