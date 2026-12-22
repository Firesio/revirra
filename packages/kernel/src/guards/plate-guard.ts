import {
  MAX_PLATES_CARRIED,
  PLATE_STEEL_KG,
  canReachPlate,
  normalizePlateText,
  platesHeldBy,
} from "../helpers/plate-store";
import { canNodeAccessStructure } from "../helpers/state-utils";
import type { AgentUnit, DiegeticFault, InscribeInput, MovePlateInput, WorldState } from "../types/index";
import { checkBomShortfall } from "./bom-and-power";
import type { GuardContext } from "./pipeline";

export function plateGuard(ctx: GuardContext): DiegeticFault | null {
  if (ctx.command.tool === "inscribe") {
    return checkInscribe(ctx.state, ctx.agent, ctx.command);
  }
  return ctx.command.tool === "move_plate" ? checkMovePlate(ctx.state, ctx.agent, ctx.command) : null;
}

function reject(message: string, code: DiegeticFault["code"] = "CMD_REJECTED"): DiegeticFault {
  return { code, message: `[CMD_REJECTED] ${message}` };
}

function checkReach(state: WorldState, agent: AgentUnit, plateId: string): DiegeticFault | null {
  const plate = state.plates[plateId];
  if (!plate) {
    return reject(`no plate ${plateId} on record — it may have weathered away`, "INVALID_TARGET");
  }
  return canReachPlate(state, agent, plate)
    ? null
    : reject("plate outside manipulator reach — it must be in your bay, on this ground, or in an unlocked structure here", "COLOCATION_REQUIRED");
}

function checkBayRoom(state: WorldState, unit: AgentUnit): DiegeticFault | null {
  return platesHeldBy(state, { kind: "unit", unitId: unit.agentId }).length >= MAX_PLATES_CARRIED
    ? reject(`${unit.callsign} plate rack holds ${MAX_PLATES_CARRIED} at most`)
    : null;
}

function checkInscribe(state: WorldState, agent: AgentUnit, input: InscribeInput): DiegeticFault | null {
  const text = normalizePlateText(input.text ?? "");
  if (text.length === 0 && !input.copyOf) {
    return reject("nothing to inscribe — give text, or copy_of an existing plate");
  }
  const reach = input.copyOf ? checkReach(state, agent, input.copyOf) : null;
  return reach ?? checkBayRoom(state, agent) ?? checkBomShortfall(state, agent, { scrap_steel: PLATE_STEEL_KG });
}

function checkMovePlate(state: WorldState, agent: AgentUnit, input: MovePlateInput): DiegeticFault | null {
  const reach = checkReach(state, agent, input.plateId);
  if (reach || input.op === "break") {
    return reach;
  }
  const inOwnBay = state.plates[input.plateId]?.holder.kind === "unit";
  if (input.op === "take") {
    return inOwnBay ? reject("plate is already in your bay") : checkBayRoom(state, agent);
  }
  if (!inOwnBay) {
    return reject("take the plate into your bay first");
  }
  return input.op === "give" ? checkReceiver(state, agent, input) : checkShelf(state, agent, input);
}

function checkReceiver(state: WorldState, agent: AgentUnit, input: MovePlateInput): DiegeticFault | null {
  const peer = input.targetId ? state.agents[input.targetId] : undefined;
  if (!peer || peer.agentId === agent.agentId || peer.lifecycleState === "DESTROYED") {
    return reject("receiving unit not found", "INVALID_TARGET");
  }
  return peer.h3Index === agent.h3Index
    ? checkBayRoom(state, peer)
    : reject("receiving unit outside manipulator reach — co-location required", "COLOCATION_REQUIRED");
}

function checkShelf(state: WorldState, agent: AgentUnit, input: MovePlateInput): DiegeticFault | null {
  if (!input.targetId) {
    return null;
  }
  const s = state.structures[input.targetId];
  if (!s || s.h3Index !== agent.h3Index || s.status === "IN_PROGRESS") {
    return reject("no finished structure with that identifier on this cell", "INVALID_TARGET");
  }
  return canNodeAccessStructure(agent, s)
    ? null
    : reject("mechanical access interlock engaged by owner", "STRUCTURE_LOCKED");
}
