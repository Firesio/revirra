import { computeChassisStats } from "../helpers/chassis-math";
import { collectHexRing, findHexPath } from "../helpers/hex-math";
import {
  canNodeAccessStructure,
  hasLandingPad,
  isFordFlooded,
  isNodeAuthorizedForStructure,
} from "../helpers/state-utils";
import { canReachPlate, plateCell } from "../helpers/plate-store";
import { isLandmarkHere } from "../helpers/landmarks";
import type { AgentUnit, DiegeticFault, H3Index, HexCell, ServiceInput } from "../types/index";
import type { GuardContext } from "./pipeline";

export function coLocationGuard(ctx: GuardContext): DiegeticFault | null {
  const cmd = ctx.command;
  switch (cmd.tool) {
    case "give":
      return checkPeerCoLocation(ctx, cmd.targetAgentId);
    case "cargo":
      // A lock never keeps a seller from taking back what they left in escrow.
      return cmd.targetId ? checkStructureAccess(ctx, cmd.targetId, cmd.op !== "escrow_cancel") : null;
    case "dismantle":
      return checkOwnedStructureCoLocation(ctx, cmd.structureId);
    case "service":
      return checkServiceCoLocation(ctx, cmd);
    case "inspect":
      return checkInspectReach(ctx, cmd.targetId);
    case "engage":
      return checkEngageCoLocation(ctx, cmd.verb, cmd.targetId);
    default:
      return null;
  }
}

function checkPeerCoLocation(
  ctx: GuardContext,
  targetAgentId: string,
): DiegeticFault | null {
  const peer = ctx.state.agents[targetAgentId];
  if (!peer) {
    return {
      code: "INVALID_TARGET",
      message: `[CMD_REJECTED] no chassis called ${targetAgentId}`,
    };
  }
  if (peer.h3Index !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] the target is not on this cell: drive to it first",
    };
  }
  return null;
}

function checkStructureAccess(
  ctx: GuardContext,
  structureId: string,
  checkLock: boolean,
): DiegeticFault | null {
  const s = ctx.state.structures[structureId];
  if (!s) {
    return {
      code: "INVALID_TARGET",
      message: `[CMD_REJECTED] no structure ${structureId}`,
    };
  }
  if (s.h3Index !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] the target is not on this cell: drive to it first",
    };
  }
  if (checkLock && !canNodeAccessStructure(ctx.agent, s)) {
    return {
      code: "STRUCTURE_LOCKED",
      message: `[CMD_REJECTED] ${structureId} is locked: only NODE:${s.ownerNodeId} and the nodes in its allow_nodes may use it`,
    };
  }
  return null;
}

function checkOwnedStructureCoLocation(
  ctx: GuardContext,
  structureId: string,
): DiegeticFault | null {
  const fault = checkStructureAccess(ctx, structureId, false);
  if (fault) {
    return fault;
  }
  const s = ctx.state.structures[structureId];
  if (s && s.ownerNodeId !== ctx.agent.nodeId) {
    return {
      code: "CMD_REJECTED",
      message: `[CMD_REJECTED] ${structureId} belongs to NODE:${s.ownerNodeId}: only its owner may take it down`,
    };
  }
  return null;
}

function checkServiceCoLocation(
  ctx: GuardContext,
  cmd: ServiceInput,
): DiegeticFault | null {
  if (cmd.action === "retrofit") {
    return checkRetrofitBay(ctx);
  }
  if (cmd.action === "upgrade") {
    return checkUpgradeAccess(ctx, cmd.targetId);
  }
  if (cmd.action === "tow") {
    return checkTowPreconditions(ctx, cmd.targetId, cmd.targetH3);
  }
  if (cmd.targetId === "self" || cmd.targetId === ctx.agent.agentId) {
    return null;
  }
  if (ctx.state.agents[cmd.targetId]) {
    return checkPeerCoLocation(ctx, cmd.targetId);
  }
  return checkStructureAccess(ctx, cmd.targetId, false);
}

function checkRetrofitBay(ctx: GuardContext): DiegeticFault | null {
  const hasBay = Object.values(ctx.state.structures).some(
    (s) =>
      s.h3Index === ctx.agent.h3Index &&
      s.status === "OPERATIONAL" &&
      canNodeAccessStructure(ctx.agent, s) &&
      hasShelterChannel(ctx, s.template),
  );
  if (!hasBay) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] modules are fitted at a working shelter_repair_bay on this cell that is open to you",
    };
  }
  return null;
}

function checkUpgradeAccess(
  ctx: GuardContext,
  structureId: string,
): DiegeticFault | null {
  const fault = checkStructureAccess(ctx, structureId, false);
  if (fault) {
    return fault;
  }
  const s = ctx.state.structures[structureId];
  if (s && !isNodeAuthorizedForStructure(ctx.agent, s)) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] only the owner and the nodes in its allow_nodes may refit this structure",
    };
  }
  return null;
}

function checkTowPreconditions(
  ctx: GuardContext,
  targetId: string,
  targetH3: string | undefined,
): DiegeticFault | null {
  if (ctx.agent.loadout !== "HAULER") {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] only a HAULER carries a tow rig",
    };
  }
  if (targetId === "self" || targetId === ctx.agent.agentId) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] cannot tow self" };
  }
  const colocation = checkPeerCoLocation(ctx, targetId);
  if (colocation) {
    return colocation;
  }
  const peer = ctx.state.agents[targetId];
  if (peer && !isTowable(ctx, peer)) {
    const limit = peer.nodeId === ctx.agent.nodeId ? "is below 20% battery or has a worn drive" : "of another node is shut down or cannot drive at all";
    return { code: "CMD_REJECTED", message: `[CMD_REJECTED] ${peer.callsign} can still drive: tow works only when a chassis ${limit}` };
  }
  return checkTowDestination(ctx, targetH3);
}

/** Somebody else's chassis may only be moved when it truly cannot move itself. */
function isTowable(ctx: GuardContext, peer: AgentUnit): boolean {
  if (peer.lifecycleState === "SHUTDOWN" || peer.chassis.subsystems.drive <= 0.05) {
    return true;
  }
  const isWeak = peer.chassis.subsystems.drive < 0.4 || computeChassisStats(peer, ctx.catalogue).batteryPct < 20;
  return peer.nodeId === ctx.agent.nodeId && isWeak;
}

function checkTowDestination(
  ctx: GuardContext,
  targetH3: string | undefined,
): DiegeticFault | null {
  const current = ctx.state.cells[ctx.agent.h3Index];
  const target = targetH3 ? ctx.state.cells[targetH3] : undefined;
  if (!current || !target) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] tow destination beyond charted ground" };
  }
  if (target.h3Index === current.h3Index || !current.neighbors.includes(target.h3Index)) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] target_h3 must be one of the six cells around this one: a tow goes one cell at a time" };
  }
  return checkTargetPassable(ctx, target);
}

function hasShelterChannel(ctx: GuardContext, template: string): boolean {
  const design = ctx.catalogue.designs[template];
  if (!design) {
    return false;
  }
  return design.channels.some((c) => c.type === "ShelterRetrofitBay");
}

function checkInspectReach(
  ctx: GuardContext,
  targetId: string,
): DiegeticFault | null {
  const reach = new Set(collectHexRing(ctx.state, ctx.agent.h3Index, 1));
  const targetH3 = resolveTargetH3(ctx, targetId);
  if (targetH3 === null) {
    return {
      code: "INVALID_TARGET",
      message: `[CMD_REJECTED] nothing called ${targetId} here. Use the id of a structure, chassis, wreck or plate, or the name of the landmark on this cell`,
    };
  }
  const plate = ctx.state.plates[targetId];
  if (plate && !canReachPlate(ctx.state, ctx.agent, plate)) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] a plate can only be read from your bay, the ground underfoot, or an unlocked structure here",
    };
  }
  if (!reach.has(targetH3)) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] too far to read: inspect reaches this cell and the six around it",
    };
  }
  return null;
}

function checkEngageCoLocation(
  ctx: GuardContext,
  verb: string,
  targetId: string,
): DiegeticFault | null {
  if (verb === "jam") {
    return null;
  }
  if (verb === "occupy") {
    if (targetId !== ctx.agent.h3Index && targetId !== "here") {
      return {
        code: "COLOCATION_REQUIRED",
        message: "[CMD_REJECTED] chassis must be positioned on target cell to occupy",
      };
    }
    if (hasLandingPad(ctx.state, ctx.agent.h3Index)) {
      return { code: "CMD_REJECTED", message: "[CMD_REJECTED] a landing pad must stay clear for incoming pods" };
    }
    return null;
  }
  const targetH3 = resolveTargetH3(ctx, targetId);
  if (targetH3 === null) {
    return {
      code: "INVALID_TARGET",
      message: `[CMD_REJECTED] nothing called ${targetId} on this cell`,
    };
  }
  if (targetH3 !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] the target is not on this cell: drive to it first",
    };
  }
  return null;
}

function resolveTargetH3(ctx: GuardContext, targetId: string): H3Index | null {
  const agent = ctx.state.agents[targetId];
  if (agent) {
    return agent.h3Index;
  }
  const structure = ctx.state.structures[targetId];
  if (structure) {
    return structure.h3Index;
  }
  const wreck = ctx.state.wrecks[targetId];
  if (wreck) {
    return wreck.h3Index;
  }
  const plate = ctx.state.plates[targetId];
  if (plate) {
    return plateCell(ctx.state, plate) ?? null;
  }
  const cell = ctx.state.cells[targetId];
  if (cell) {
    return cell.h3Index;
  }
  const here = ctx.state.cells[ctx.agent.h3Index];
  return here && isLandmarkHere(here, targetId) ? here.h3Index : null;
}

export function terrainFordGuard(ctx: GuardContext): DiegeticFault | null {
  if (ctx.command.tool !== "navigate") {
    return null;
  }
  const current = ctx.state.cells[ctx.agent.h3Index];
  const target = ctx.state.cells[ctx.command.targetH3];
  if (!current || !target) {
    return {
      code: "INVALID_TARGET",
      message: "[CMD_REJECTED] navigation coordinates beyond charted ground",
    };
  }
  if (target.h3Index === current.h3Index) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] chassis already stands on that cell" };
  }
  const obstacle = checkTargetPassable(ctx, target);
  if (obstacle) {
    return obstacle;
  }
  if (findHexPath(ctx.state, current.h3Index, target.h3Index, ctx.agent.agentId).length === 0) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] no drivable overland way to that cell — open water, flooded fords or a held pass in between" };
  }
  return null;
}

function checkTargetPassable(
  ctx: GuardContext,
  target: HexCell,
): DiegeticFault | null {
  if (target.isWater && !target.fordableRuin) {
    return {
      code: "WATER_IMPENETRABLE",
      message: "[CMD_REJECTED] deep water: no chassis can drive there",
    };
  }
  if (isFordFlooded(ctx.state, target)) {
    return {
      code: "FORD_FLOODED",
      message: "[CMD_REJECTED] the ford there is under flood water for now",
    };
  }
  if (target.occupiedByUnitId !== null && target.occupiedByUnitId !== ctx.agent.agentId) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] another chassis holds that cell and lets nobody through",
    };
  }
  return null;
}
