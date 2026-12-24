import { canScavenge, seedToTake } from "../guards/load-guard";
import { describeRack, formatAmount, formatLoad, rackRoom } from "../helpers/cargo-rack";
import { digEffort, takeFromDeposit } from "../helpers/deposits";
import { cutCover } from "../helpers/living-cover";
import { addMaterial, clamp, emitEvent, getMaterialQty, markDirtyAgent, markDirtyCell } from "../helpers/state-utils";
import { leaveTrace } from "../helpers/traces";
import type { AgentUnit, CatalogueData, DomainEvent, ExtractInput, HexCell, MaterialId, MaterialRecord, WorldState } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

/** Strip work throws away half as much again as it loads. */
const STRIP_WASTE = 0.5;
const SCAVENGE_KG = { silicon_waste: 15, copper: 8 } as const;

interface DigInput extends ExtractInput {
  readonly material: MaterialId;
}

/** What a dig order can really bring aboard here and now. */
export function diggableKg(state: WorldState, agent: AgentUnit, input: ExtractInput, catalogue: CatalogueData): number {
  const cell = state.cells[agent.h3Index];
  if (!cell || input.material === "biomass") {
    return input.targetKg;
  }
  return Math.min(input.targetKg, getMaterialQty(cell.resources, input.material), rackRoom(agent, catalogue, input.material));
}

function isDig(input: ExtractInput): input is DigInput {
  return input.material !== "biomass";
}

export function completeExtract(state: WorldState, agent: AgentUnit, input: ExtractInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return undone("no ground under the chassis");
  }
  if (!isDig(input)) {
    return harvestBiomassAsFuel(state, agent, cell, input.targetKg);
  }
  const report = digDeposit(state, agent, input, catalogue);
  if (input.mode === "strip" && report.ok) {
    emitEvent(state, events, {
      type: "STRIP_MINED",
      agentId: agent.agentId,
      h3Index: cell.h3Index,
      summary: `${agent.callsign} strip-mined ${input.material} and dumped the tailings`,
    });
  }
  return report;
}

export function digDeposit(state: WorldState, agent: AgentUnit, input: DigInput, catalogue: CatalogueData): TaskReport {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return undone("no ground under the chassis");
  }
  const { material, targetKg } = input;
  const roomBefore = rackRoom(agent, catalogue, material);
  const dug = takeFromDeposit(cell, material, Math.min(targetKg, roomBefore));
  if (dug <= 0) {
    return undone(roomBefore <= 0 ? "the cargo rack is full" : `no ${material} left in this cell`);
  }
  addMaterial(agent.inventory, material, dug);
  if (input.mode === "strip") {
    takeFromDeposit(cell, material, dug * STRIP_WASTE);
    cell.revivalMetrics.soilHealth = clamp(cell.revivalMetrics.soilHealth - 0.18, 0, 1);
    cell.tailingsLoad = clamp(cell.tailingsLoad + 0.35, 0, 1);
  }
  leaveTrace(state, agent, `${input.mode === "strip" ? "strip-dug" : "dug"} ${material}`);
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  const short = dug + 0.05 >= targetKg ? "" : ` of ${String(targetKg)} asked, ${roomBefore <= targetKg && rackRoom(agent, catalogue, material) < 1 ? "no room for more in the rack" : "the deposit is worked out"}`;
  const effort = getMaterialQty(cell.resources, material) > 0 ? digEffort(cell, material, catalogue) : 1;
  const deeper = effort >= 1.2 ? `; the rest lies deeper and takes ${effort.toFixed(1)}x the time and charge of fresh ground` : "";
  return done(`${formatAmount(material, dug)} loaded${short}, ${describeRack(agent, catalogue)}${deeper}`);
}

function harvestBiomassAsFuel(state: WorldState, agent: AgentUnit, cell: HexCell, targetKg: number): TaskReport {
  const harvest = Math.min(cell.revivalMetrics.biomass, targetKg / 100);
  if (harvest <= 0) {
    return undone("nothing grows on this cell");
  }
  cutCover(cell, harvest);
  leaveTrace(state, agent, "cut the living cover");
  const slag = Number((harvest * 40).toFixed(2));
  addMaterial(agent.inventory, "carbon_slag", slag);
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  return done(`living cover cut, ${formatAmount("carbon_slag", slag)} loaded`);
}

export function completeScavenge(state: WorldState, agent: AgentUnit, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const cell = state.cells[agent.h3Index];
  if (!cell || !canScavenge(cell)) {
    return undone("nothing left to salvage here");
  }
  const found: MaterialRecord = {};
  if (cell.poi && (cell.poi.precisionPartsCache ?? 0) > 0 && rackRoom(agent, catalogue, "precision_parts") >= 1) {
    cell.poi.precisionPartsCache = (cell.poi.precisionPartsCache ?? 1) - 1;
    addMaterial(agent.inventory, "precision_parts", 1);
    addMaterial(found, "precision_parts", 1);
  }
  const seed = seedToTake(cell);
  if (cell.poi && seed && rackRoom(agent, catalogue, seed) >= 1) {
    cell.poi.bioSamplesRemaining = (cell.poi.bioSamplesRemaining ?? 1) - 1;
    addMaterial(agent.inventory, seed, 1);
    addMaterial(found, seed, 1);
    emitEvent(state, events, { type: "SEED_RECOVERED", agentId: agent.agentId, h3Index: cell.h3Index, summary: `${agent.callsign} lifted a living ${seed} capsule out of a bio_vault` });
  }
  for (const material of ["silicon_waste", "copper"] as const) {
    const taken = takeFromDeposit(cell, material, Math.min(SCAVENGE_KG[material], rackRoom(agent, catalogue, material)));
    addMaterial(agent.inventory, material, taken);
    addMaterial(found, material, taken);
  }
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  const load = formatLoad(found);
  if (!load) {
    return undone("the cargo rack is full");
  }
  leaveTrace(state, agent, "searched the ruins");
  emitEvent(state, events, { type: "SCAVENGE_COMPLETED", agentId: agent.agentId, h3Index: cell.h3Index, summary: `${agent.callsign} salvaged ${load}` });
  const partsLeft = cell.poi?.precisionPartsCache ?? 0;
  return done(`${load} found${partsLeft > 0 ? `, ${String(partsLeft)} precision_parts still in there` : ""}${seed ? `, ${String(cell.poi?.bioSamplesRemaining ?? 0)} capsules left asleep in the vault` : ""}, ${describeRack(agent, catalogue)}`);
}
