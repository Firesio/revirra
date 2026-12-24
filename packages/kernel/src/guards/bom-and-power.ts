import { formatAmount } from "../helpers/cargo-rack";
import { VENT_INDEX } from "../helpers/landmarks";
import { structureKg } from "../helpers/structure-end";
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
  CatalogueData,
  DiegeticFault,
  MaterialId,
  MaterialRecord,
  StructureInstance,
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
    return validateBuildCommand(ctx, ctx.command.template);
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
    return { code: "INVALID_TARGET", message: `[CMD_REJECTED] no structure ${structureId}` };
  }
  if (s.status !== "OPERATIONAL") {
    return { code: "CMD_REJECTED", message: `[CMD_REJECTED] ${s.structureId} is ${s.status}: only a working structure can be refitted` };
  }
  if (s.tier >= 3) {
    return { code: "CMD_REJECTED", message: "[CMD_REJECTED] structure is already MK-III, the last mark" };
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
      message: "[CMD_REJECTED] battery is empty: recharge first, or wait for sunlight",
    };
  }
  return null;
}

function validateBuildCommand(
  ctx: GuardContext,
  template: string,
): DiegeticFault | null {
  const design = ctx.catalogue.designs[template];
  if (!design || design.comesWithPod) {
    return {
      code: "FAB_REJECTED",
      message: `[FAB_REJECTED] no structure called ${template}. Known: ${Object.values(ctx.catalogue.designs).filter((d) => !d.comesWithPod).map((d) => d.id).join(", ")}`,
    };
  }
  const cell = ctx.state.cells[ctx.agent.h3Index];
  if (!cell) {
    return { code: "INVALID_TARGET", message: "[CMD_REJECTED] invalid surface cell" };
  }
  if (design.requiresGeothermal && cell.geothermalIndex < VENT_INDEX) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] no geothermal_vent on this cell to tap",
    };
  }
  return findUnfinished(ctx.state, ctx.agent, template) ? null : checkBomShortfall(ctx.state, ctx.agent, design.bom);
}

/** An unfinished structure of this node on this cell: building the same thing goes on with it. */
export function findUnfinished(state: WorldState, agent: AgentUnit, template: string): StructureInstance | undefined {
  return Object.values(state.structures).find(
    (s) => s.h3Index === agent.h3Index && s.template === template && s.ownerNodeId === agent.nodeId && s.status === "IN_PROGRESS",
  );
}

function validateRetrofitBom(
  ctx: GuardContext,
  moduleId?: string,
): DiegeticFault | null {
  if (!moduleId || !(moduleId in ctx.catalogue.retrofits)) {
    return {
      code: "FAB_REJECTED",
      message: `[FAB_REJECTED] no such AUX module. Known: ${Object.keys(ctx.catalogue.retrofits).join(", ")}`,
    };
  }
  const hasEmptySlot =
    ctx.agent.auxRetrofits[0] === null || ctx.agent.auxRetrofits[1] === null;
  if (!hasEmptySlot) {
    return {
      code: "CMD_REJECTED",
      message: "[CMD_REJECTED] both AUX bays are taken: remove a module first",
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
      missing.push(formatAmount(mat, need - avail));
    }
  }
  if (missing.length > 0) {
    return {
      code: "BOM_SHORTFALL",
      message: `[BOM_SHORTFALL] still missing ${missing.join(", ")}`,
    };
  }
  return null;
}

const STRUCTURE_REPAIR_PCT = 35;
const HULL_REPAIR_PCT = 25;

/** How much one repair job mends with the steel at hand, and how much of it that takes. */
export function repairableByPct(state: WorldState, agent: AgentUnit, target: AgentUnit | StructureInstance, catalogue: CatalogueData): { pct: number; steelKg: number } {
  const isStructure = "structureId" in target;
  const worn = 100 - (isStructure ? target.integrityPct : target.chassis.hullPct);
  const kgPerPct = isStructure ? (structureKg(target, catalogue) * catalogue.wear.repairSteelShare) / 100 : catalogue.wear.hullSteelKgPerPct;
  const wanted = Math.min(worn, isStructure ? STRUCTURE_REPAIR_PCT : HULL_REPAIR_PCT);
  const pct = Math.min(wanted, countAvailableMaterial(state, agent, "scrap_steel") / kgPerPct);
  return { pct, steelKg: pct * kgPerPct };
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
