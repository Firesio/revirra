/** Refuses work that would do nothing: no such deposit, nothing aboard, no room, nothing to take. */

import { FULL_BATTERY_GAP_KWH, canChargeHere, missingChargeKwh } from "../helpers/cell-bus";
import { formatAmount, rackRoom, storeRoomKg } from "../helpers/cargo-rack";
import { canNodeAccessStructure, getMaterialQty } from "../helpers/state-utils";
import { ALL_MATERIALS } from "../types/index";
import type {
  AgentUnit,
  CargoInput,
  DiegeticFault,
  EngageInput,
  ExtractInput,
  GiveInput,
  HexCell,
  MaterialRecord,
  SeedId,
  ServiceInput,
  StructureInstance,
  WorldState,
} from "../types/index";
import { countAvailableMaterial, repairableByPct } from "./bom-and-power";
import { isEscrowOp } from "./escrow-guard";
import type { GuardContext } from "./pipeline";

const refuse = (message: string, code: DiegeticFault["code"] = "CMD_REJECTED"): DiegeticFault => ({ code, message: `[CMD_REJECTED] ${message}` });
const RACK_FULL = "the cargo rack has no room for more of that";
const VAULT_IDS = new Set(["vault_cryo_core", "bio_vault"]);

export function loadGuard(ctx: GuardContext): DiegeticFault | null {
  const cmd = ctx.command;
  const cell = ctx.state.cells[ctx.agent.h3Index];
  if (!cell) return null;
  switch (cmd.tool) {
    case "extract":
      return checkExtract(ctx, cell, cmd);
    case "scavenge":
      return canScavenge(cell) ? null : refuse("nothing left to salvage here: no parts cache, seed capsules, silicon_waste or copper");
    case "cargo":
      return isEscrowOp(cmd.op) ? null : checkCargo(ctx, cell, cmd);
    case "give":
      return checkGive(ctx, cmd);
    case "service":
      return checkService(ctx, cmd);
    case "engage":
      return checkEngage(ctx, cell, cmd);
    default:
      return null;
  }
}

function listed(record: MaterialRecord): string {
  const names = ALL_MATERIALS.filter((m) => getMaterialQty(record, m) > 0);
  return names.length > 0 ? names.join(", ") : "none";
}

function checkExtract(ctx: GuardContext, cell: HexCell, cmd: ExtractInput): DiegeticFault | null {
  if (cmd.material === "biomass") {
    if (cmd.mode !== "strip") return refuse("biomass is only taken in strip mode: it kills what grows here");
    return cell.revivalMetrics.biomass > 0 ? null : refuse("nothing grows on this cell");
  }
  if (getMaterialQty(cell.resources, cmd.material) <= 0) {
    return refuse(`no ${cmd.material} deposit in this cell. Deposits here: ${listed(cell.resources)}`);
  }
  return rackRoom(ctx.agent, ctx.catalogue, cmd.material) > 0 ? null : refuse(RACK_FULL);
}

/** The capsule a careful hand can lift out of a vault here without waking the others. */
export function seedToTake({ poi }: HexCell): SeedId | undefined {
  return poi?.type === "bio_vault" && poi.intactCryoCore && (poi.bioSamplesRemaining ?? 0) > 0 ? (poi.seedKind ?? "seed_moss") : undefined;
}

export function canScavenge(cell: HexCell): boolean {
  return seedToTake(cell) !== undefined || (cell.poi?.precisionPartsCache ?? 0) > 0 || getMaterialQty(cell.resources, "silicon_waste") > 0 || getMaterialQty(cell.resources, "copper") > 0;
}

/** The structure goods go into or come out of: the one named, else a depot here that is open to this chassis. */
export function findStore(state: WorldState, agent: AgentUnit, targetId: string | undefined): StructureInstance | undefined {
  if (targetId) return state.structures[targetId];
  return Object.values(state.structures).find(
    (s) => s.h3Index === agent.h3Index && s.template === "storage_depot" && s.status === "OPERATIONAL" && canNodeAccessStructure(agent, s),
  );
}

function checkCargo(ctx: GuardContext, cell: HexCell, cmd: CargoInput): DiegeticFault | null {
  const usesStore = cmd.op === "deposit" || cmd.op === "withdraw";
  if (!usesStore && cmd.targetId) return refuse(`${cmd.op} works with the open ground: use ${cmd.op === "pickup" ? "withdraw" : "deposit"} for a structure`);
  const store = usesStore ? findStore(ctx.state, ctx.agent, cmd.targetId) : undefined;
  if (usesStore && !store) return refuse(`no storage_depot here that is open to you: name a structure in target, or use ${cmd.op === "deposit" ? "drop" : "pickup"} for the ground`);
  if (store && store.status !== "OPERATIONAL") return refuse(`${store.structureId} is ${store.status} and takes no cargo`);
  const isLoading = cmd.op === "pickup" || cmd.op === "withdraw";
  const source = isLoading ? (store?.storageInventory ?? cell.groundItems) : ctx.agent.inventory;
  const wanted = cmd.item === "all" ? ALL_MATERIALS.filter((m) => getMaterialQty(source, m) > 0) : [cmd.item];
  if (!wanted.some((m) => getMaterialQty(source, m) > 0)) {
    return refuse(`${cmd.item === "all" ? "nothing" : `no ${cmd.item}`} ${isLoading ? (store ? `in ${store.structureId}` : "on the ground here") : "aboard"}. There is: ${listed(source)}`);
  }
  if (isLoading) return wanted.some((m) => rackRoom(ctx.agent, ctx.catalogue, m) > 0) ? null : refuse(RACK_FULL);
  return store && storeRoomKg(store, ctx.catalogue) < 0.1 ? refuse(`${store.structureId} is full`) : null;
}

function checkGive(ctx: GuardContext, cmd: GiveInput): DiegeticFault | null {
  const peer = ctx.state.agents[cmd.targetAgentId];
  if (getMaterialQty(ctx.agent.inventory, cmd.item) <= 0) return refuse(`no ${cmd.item} aboard. There is: ${listed(ctx.agent.inventory)}`);
  if (peer?.agentId === ctx.agent.agentId) return refuse("a chassis cannot hand goods to itself");
  return peer && rackRoom(peer, ctx.catalogue, cmd.item) <= 0 ? refuse(`${peer.callsign} has no room for ${formatAmount(cmd.item, cmd.qty)}`) : null;
}

const NO_STEEL = "a repair takes scrap_steel: none in cargo, on the ground or in a store here that is open to you";

function isIntact(unit: AgentUnit): boolean {
  return unit.chassis.hullPct >= 99.5 && Object.values(unit.chassis.subsystems).every((health) => health >= 0.995);
}

function checkService(ctx: GuardContext, cmd: ServiceInput): DiegeticFault | null {
  if (cmd.action !== "repair" && cmd.action !== "recharge" && cmd.action !== "wash") return null;
  const unit = cmd.targetId === "self" ? ctx.agent : ctx.state.agents[cmd.targetId];
  if (cmd.action === "wash") return checkWash(ctx, unit);
  if (unit && cmd.action === "recharge") return checkRecharge(ctx, unit);
  if (unit) return checkUnitRepair(ctx, unit);
  const s = ctx.state.structures[cmd.targetId];
  if (!s) return null;
  if (cmd.action === "recharge") return refuse("recharge fills the battery of a chassis: use 'self' or a chassis here");
  if (s.status === "IN_PROGRESS") return refuse(`${s.structureId} was never finished: order build ${s.template} here to go on with it`);
  if (s.integrityPct >= 99.5) return refuse(`${s.structureId} has nothing to repair`);
  return repairableByPct(ctx.state, ctx.agent, s, ctx.catalogue).pct > 0 ? null : refuse(NO_STEEL);
}

function checkWash(ctx: GuardContext, unit: AgentUnit | undefined): DiegeticFault | null {
  if (!unit) return refuse("wash takes the acid off a chassis: use 'self' or a chassis here");
  if ((unit.acidFilm ?? 0) <= 0) return refuse(`no acid film on ${unit.callsign}`);
  return countAvailableMaterial(ctx.state, ctx.agent, "fresh_water") > 0 ? null : refuse("washing takes fresh_water: none in cargo, on the ground or in a store here that is open to you");
}

function checkUnitRepair(ctx: GuardContext, unit: AgentUnit): DiegeticFault | null {
  if (isIntact(unit)) return refuse(`${unit.callsign} has nothing to repair`);
  const needsSteelOnly = Object.values(unit.chassis.subsystems).every((health) => health >= 0.995);
  return needsSteelOnly && repairableByPct(ctx.state, ctx.agent, unit, ctx.catalogue).pct <= 0 ? refuse(NO_STEEL) : null;
}

/** A chassis can always pass on its own charge, but it cannot charge itself out of thin air. */
function checkRecharge(ctx: GuardContext, unit: AgentUnit): DiegeticFault | null {
  if (missingChargeKwh(unit, ctx.catalogue) <= FULL_BATTERY_GAP_KWH) return refuse(`battery of ${unit.callsign} is full`);
  return unit.agentId !== ctx.agent.agentId || canChargeHere(ctx.state, unit, ctx.catalogue)
    ? null
    : refuse("nothing to charge from here: a power structure on this cell, a battery_bank with charge that is open to you, or charged_electrolyte aboard is needed. Sunlight on the skin refills the battery by itself, slowly");
}

function checkEngage(ctx: GuardContext, cell: HexCell, cmd: EngageInput): DiegeticFault | null {
  if (cmd.verb === "occupy" && cell.occupiedByUnitId && cell.occupiedByUnitId !== ctx.agent.agentId) {
    return refuse("another chassis already holds this cell");
  }
  if (cmd.verb === "sabotage" && !ctx.state.structures[cmd.targetId] && !ctx.state.agents[cmd.targetId]?.occupyingH3) {
    return refuse("sabotage works on a structure, or on a chassis that holds this cell");
  }
  if (cmd.verb !== "salvage" || ctx.state.wrecks[cmd.targetId]) return null;
  if (VAULT_IDS.has(cmd.targetId)) return checkVaultStrip(cell, cmd);
  return ctx.state.agents[cmd.targetId]?.lifecycleState === "SHUTDOWN" ? null : refuse("only a wreck, a chassis that is shut down or a bio_vault cryo-core can be salvaged");
}

function checkVaultStrip(cell: HexCell, cmd: EngageInput): DiegeticFault | null {
  const { poi } = cell;
  if (poi?.type !== "bio_vault" || !poi.intactCryoCore) {
    return refuse("no bio_vault with an intact cryo-core on this cell", "INVALID_TARGET");
  }
  return cmd.confirmIrreversible
    ? null
    : {
        code: "CONFIRMATION_REQUIRED",
        message: `[CONFIRMATION_REQUIRED] stripping the cryo-core gives about 4.5 kWh at once, copper and precision_parts, but kills all ${String(poi.bioSamplesRemaining ?? 0)} remaining seed capsules for good and leaves traces. Send it again with confirm_destructive true to go ahead`,
      };
}
