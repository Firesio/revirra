import { collectHexRing } from "../helpers/hex-math";
import type { DiegeticFault, H3Index, HexCell } from "../types/index";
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
      return checkServiceCoLocation(ctx, cmd.targetId, cmd.action);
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
  if (checkLock && s.locked && s.ownerAgentId !== ctx.agent.agentId) {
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
  targetId: string,
  action: "recharge" | "repair" | "retrofit",
): DiegeticFault | null {
  if (action === "retrofit") {
    const hasBay = Object.values(ctx.state.structures).some(
      (s) =>
        s.h3Index === ctx.agent.h3Index &&
        s.status === "OPERATIONAL" &&
        (!s.locked || s.ownerAgentId === ctx.agent.agentId) &&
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
  if (targetId === "self" || targetId === ctx.agent.agentId) {
    return null;
  }
  if (ctx.state.agents[targetId]) {
    return checkPeerCoLocation(ctx, targetId);
  }
  return checkStructureAccess(ctx, targetId, false);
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
  if (
    target.h3Index !== current.h3Index &&
    !current.neighbors.includes(target.h3Index)
  ) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] target cell not adjacent — plot single-hop waypoint",
    };
  }
  return checkTargetPassable(ctx, target);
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
