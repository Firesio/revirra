import { computeChassisStats } from "../helpers/chassis-math";
import { findForeignPerimeter } from "../systems/territory-and-charter";
import {
  STRUCTURE_UPGRADE_BOMS,
  canNodeAccessStructure,
  getMaterialQty,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
  removeMaterial,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  DiegeticFault,
  MaterialId,
  MaterialRecord,
  StructureDesignSpec,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";
import type { GuardContext } from "./pipeline";

export function bomAndPowerGuard(ctx: GuardContext): DiegeticFault | null {
  const powerFault = checkMinimumPower(ctx);
  if (powerFault) {
    return powerFault;
  }
  if (ctx.command.tool === "build") {
    return validateBuildCommand(ctx, ctx.command.template, ctx.command.params);
  }
  if (
    ctx.command.tool === "service" &&
    ctx.command.action === "retrofit" &&
    !ctx.command.removeModule
  ) {
    return validateRetrofitBom(ctx, ctx.command.module);
  }
  if (ctx.command.tool === "service" && ctx.command.action === "upgrade") {
    return validateUpgradeBom(ctx, ctx.command.targetId);
  }
  return null;
}

function validateUpgradeBom(
  ctx: GuardContext,
  structureId: string,
): DiegeticFault | null {
  const s = ctx.state.structures[structureId];
  if (!s) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] structure identifier not found" };
  }
  if (s.status !== "OPERATIONAL") {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] structure must be OPERATIONAL for refit" };
  }
  if (s.tier >= 3) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] structure already refitted to MK-III, the final chassis standard" };
  }
  const nextTier: 2 | 3 = s.tier === 1 ? 2 : 3;
  return checkBomShortfall(ctx.state, ctx.agent, STRUCTURE_UPGRADE_BOMS[nextTier]);
}

function checkMinimumPower(ctx: GuardContext): DiegeticFault | null {
  if (ctx.meta.executionClass === 0 || ctx.command.tool === "standby") {
    return null;
  }
  if (ctx.command.tool === "service" && ctx.command.action === "recharge") {
    return null;
  }
  if (ctx.command.tool === "engage" && ctx.command.verb === "salvage") {
    return null;
  }
  if (ctx.agent.chassis.batteryKwh <= 0.05) {
    return {
      code: "POWER_INSUFFICIENT",
      message: "[CMD_REJECTED] battery bus depleted — recharge required",
    };
  }
  return null;
}

function validateBuildCommand(
  ctx: GuardContext,
  template: string,
  params?: Readonly<Record<string, string | number | boolean>>,
): DiegeticFault | null {
  const design = ctx.catalogue.designs[template];
  if (!design) {
    return {
      code: "FAB_REJECTED",
      message: `[FAB_REJECTED] unknown fabrication template: ${template}`,
    };
  }
  const cell = ctx.state.cells[ctx.agent.h3Index];
  if (!cell) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] invalid surface cell" };
  }
  if (design.requiresGeothermal && cell.geothermalIndex < 0.4) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] site lacks viable geothermal vent borehead",
    };
  }
  const holder = findForeignPerimeter(ctx.state, ctx.agent, cell.h3Index);
  if (holder) {
    return {
      code: "CMD_REJECTED",
      message: `[CMD_REJECTED] site lies inside the perimeter of ${holder.structureId} (NODE:${holder.ownerNodeId}) — its owner must add your node to allow_nodes first`,
    };
  }
  const stabilityFault = checkDesignStability(ctx, design, params);
  if (stabilityFault) {
    return stabilityFault;
  }
  return checkBomShortfall(ctx.state, ctx.agent, design.bom);
}

function checkDesignStability(
  ctx: GuardContext,
  design: StructureDesignSpec,
  params?: Readonly<Record<string, string | number | boolean>>,
): DiegeticFault | null {
  if (!design.stabilityMinMargin || !params || typeof params.mast_height_m !== "number") {
    return null;
  }
  const mastHeight = params.mast_height_m;
  const stats = computeChassisStats(ctx.agent, ctx.catalogue);
  const gustMs = ctx.state.clock.windSpeedMs;
  const margin = 1.45 - (mastHeight * gustMs) / 700 + stats.structuralMarginBonus;
  if (margin < design.stabilityMinMargin) {
    return {
      code: "CMD_REJECTED",
      message: `[DESIGN_CHECK] stability margin ${margin.toFixed(2)} below ${design.stabilityMinMargin.toFixed(2)} — reduce mast height or reinforce foundation`,
      details: { margin: Number(margin.toFixed(2)) },
    };
  }
  return null;
}

function validateRetrofitBom(
  ctx: GuardContext,
  moduleId?: string,
): DiegeticFault | null {
  if (!moduleId || !(moduleId in ctx.catalogue.retrofits)) {
    return {
      code: "FAB_REJECTED",
      message: "[FAB_REJECTED] unknown auxiliary retrofit module",
    };
  }
  const hasEmptySlot =
    ctx.agent.auxRetrofits[0] === null || ctx.agent.auxRetrofits[1] === null;
  if (!hasEmptySlot) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] AUX-1 and AUX-2 retrofit bays occupied",
    };
  }
  for (const id of Object.keys(ctx.catalogue.retrofits)) {
    if (id === moduleId) {
      const spec = getRetrofitSpec(ctx, id);
      if (spec) {
        return checkBomShortfall(ctx.state, ctx.agent, spec.bom);
      }
    }
  }
  return null;
}

function getRetrofitSpec(ctx: GuardContext, id: string) {
  for (const entry of Object.values(ctx.catalogue.retrofits)) {
    if (entry.id === id) {
      return entry;
    }
  }
  return null;
}

export function checkBomShortfall(
  state: WorldState,
  agent: AgentUnit,
  bom: MaterialRecord,
): DiegeticFault | null {
  const missing: string[] = [];
  for (const mat of ALL_MATERIALS) {
    const need = bom[mat] ?? 0;
    if (need <= 0) {
      continue;
    }
    const avail = countAvailableMaterial(state, agent, mat);
    if (avail + 0.0001 < need) {
      missing.push(`${Number((need - avail).toFixed(2))}x ${mat}`);
    }
  }
  if (missing.length > 0) {
    return {
      code: "BOM_SHORTFALL",
      message: `[BOM_SHORTFALL] requires ${missing.join(", ")}`,
    };
  }
  return null;
}

export function countAvailableMaterial(
  state: WorldState,
  agent: AgentUnit,
  mat: MaterialId,
): number {
  let total = getMaterialQty(agent.inventory, mat);
  const cell = state.cells[agent.h3Index];
  if (cell) {
    total += getMaterialQty(cell.groundItems, mat);
  }
  for (const s of Object.values(state.structures)) {
    if (
      s.h3Index === agent.h3Index &&
      s.status === "OPERATIONAL" &&
      canNodeAccessStructure(agent, s)
    ) {
      total += getMaterialQty(s.storageInventory, mat);
    }
  }
  return total;
}

export function deductBomMaterials(
  state: WorldState,
  agent: AgentUnit,
  bom: MaterialRecord,
): void {
  for (const mat of ALL_MATERIALS) {
    const remaining = bom[mat] ?? 0;
    if (remaining <= 0) {
      continue;
    }
    const fromAgent = removeMaterial(agent.inventory, mat, remaining);
    if (fromAgent > 0) {
      markDirtyAgent(state, agent.agentId);
    }
    deductFromHexAndDepots(state, agent, mat, remaining - fromAgent);
  }
}

function deductFromHexAndDepots(
  state: WorldState,
  agent: AgentUnit,
  mat: MaterialId,
  amount: number,
): number {
  let remaining = amount;
  const cell = state.cells[agent.h3Index];
  if (remaining > 0 && cell) {
    const fromGround = removeMaterial(cell.groundItems, mat, remaining);
    remaining -= fromGround;
    if (fromGround > 0) {
      markDirtyCell(state, cell.h3Index);
    }
  }
  for (const s of Object.values(state.structures)) {
    if (remaining <= 0) {
      break;
    }
    if (
      s.h3Index === agent.h3Index &&
      s.status === "OPERATIONAL" &&
      canNodeAccessStructure(agent, s)
    ) {
      const fromDepot = removeMaterial(s.storageInventory, mat, remaining);
      remaining -= fromDepot;
      if (fromDepot > 0) {
        markDirtyStructure(state, s.structureId);
      }
    }
  }
  return remaining;
}
