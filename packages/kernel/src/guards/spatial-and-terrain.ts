import { computeChassisStats } from "../helpers/chassis-math";
import { collectHexRing, findHexPath } from "../helpers/hex-math";
import {
  canNodeAccessStructure,
  isNodeAuthorizedForStructure,
} from "../helpers/state-utils";
import { canReachPlate, plateCell } from "../helpers/plate-store";
import type { DiegeticFault, H3Index, HexCell, ServiceInput } from "../types/index";
import type { GuardContext } from "./pipeline";

export function coLocationGuard(ctx: GuardContext): DiegeticFault | null {
  const cmd = ctx.command;
  switch (cmd.tool) {
    case "give":
      return checkPeerCoLocation(ctx, cmd.targetAgentId);
    case "cargo":
      return cmd.targetId ? checkStructureAccess(ctx, cmd.targetId, true) : null;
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
      message: "[CMD_REJECTED] target unit not found on local bus",
    };
  }
  if (peer.h3Index !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] target outside manipulator reach — co-location required",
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
      message: "[CMD_REJECTED] structure identifier not found",
    };
  }
  if (s.h3Index !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] target outside manipulator reach — co-location required",
    };
  }
  if (checkLock && !canNodeAccessStructure(ctx.agent, s)) {
    return {
      code: "STRUCTURE_LOCKED",
      message: "[CMD_REJECTED] mechanical access interlock engaged by owner",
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
  if (s && s.ownerAgentId !== ctx.agent.agentId) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] dismantle restricted to owner-commissioned structures",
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
      message: "[CMD_REJECTED] retrofit requires co-located operational repair bay",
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
      message: "[CMD_REJECTED] structure refit restricted to owning or authorized node",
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
      message: "[CMD_REJECTED] tow rig requires HAULER chassis loadout",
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
  const stats = peer ? computeChassisStats(peer, ctx.catalogue) : null;
  const disabled = peer
    ? peer.lifecycleState === "SHUTDOWN" ||
      (stats !== null && stats.batteryPct < 20) ||
      peer.chassis.subsystems.drive < 0.4
    : false;
  if (!disabled) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] target chassis retains nominal drive authority",
    };
  }
  return checkTowDestination(ctx, targetH3);
}

function checkTowDestination(
  ctx: GuardContext,
  targetH3: string | undefined,
): DiegeticFault | null {
  const current = ctx.state.cells[ctx.agent.h3Index];
  const target = targetH3 ? ctx.state.cells[targetH3] : undefined;
  if (!current || !target) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] tow destination outside mapped sector" };
  }
  if (target.h3Index === current.h3Index || !current.neighbors.includes(target.h3Index)) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] tow destination must be adjacent single-hop cell" };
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
      message: "[CMD_REJECTED] inspection target not present in local registry",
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
      message: "[CMD_REJECTED] target outside optical sensor range",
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
  if (verb === "lock") {
    return checkOwnedStructureCoLocation(ctx, targetId);
  }
  if (verb === "occupy") {
    if (targetId !== ctx.agent.h3Index && targetId !== "here") {
      return {
        code: "COLOCATION_REQUIRED",
        message: "[CMD_REJECTED] chassis must be positioned on target cell to occupy",
      };
    }
    if (ctx.agent.h3Index === ctx.state.landingCorridorH3) {
      return { code: "CMD_REJECTED", message: "[CMD_REJECTED] EQA landing corridor must stay clear for incoming pods" };
    }
    return null;
  }
  const targetH3 = resolveTargetH3(ctx, targetId);
  if (targetH3 === null) {
    return {
      code: "INVALID_TARGET",
      message: "[CMD_REJECTED] target not found on surface manifest",
    };
  }
  if (targetH3 !== ctx.agent.h3Index) {
    return {
      code: "COLOCATION_REQUIRED",
      message: "[CMD_REJECTED] target outside manipulator reach — co-location required",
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
  if (targetId === "vault_cryo_core" || targetId === "bio_vault" || targetId === "black_box") {
    const here = ctx.state.cells[ctx.agent.h3Index];
    if (here?.poi) {
      return here.h3Index;
    }
  }
  return null;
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
      message: "[CMD_REJECTED] navigation coordinates outside mapped sector",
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
      message: "[CMD_REJECTED] deep water barrier impassable to non-amphibious chassis",
    };
  }
  if (target.fordableRuin && target.fordFloodedUntilEpochMin > ctx.state.clock.epochMin) {
    return {
      code: "FORD_FLOODED",
      message: "[CMD_REJECTED] fordable piling crossing submerged by flash flood",
    };
  }
  if (target.occupiedByUnitId !== null && target.occupiedByUnitId !== ctx.agent.agentId) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] narrow passage physically obstructed by another chassis",
    };
  }
  return null;
}
