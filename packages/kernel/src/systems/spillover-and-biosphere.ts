import type { EmissionRecord } from "../channels/index";
import {
  computeWindAlignmentMultiplier,
  findContiguousGreenClusters,
  findDownhillNeighbors,
} from "../helpers/hex-math";
import {
  clamp,
  emitEvent,
  getMaterialQty,
  hasActiveWeather,
  markDirtyCell,
} from "../helpers/state-utils";
import { refillDeposit } from "../helpers/deposits";
import { cutCover, sow } from "../helpers/living-cover";
import { windAt } from "../helpers/sky";
import { crossedInterval } from "../helpers/world-interval";
import type { CatalogueData, DomainEvent, HexCell, WorldState } from "../types/index";

/** Every cell drifts back slowly; doing it hourly keeps a quiet world from rewriting itself each step. */
const AIR_RECOVERY_INTERVAL_MIN = 60;
/** Ground somebody is healing filters its own air up to here. */
const TENDED_AIR = 0.65;

export function runSpilloverAndBiosphereSystem(
  state: WorldState,
  stepMin: number,
  emissions: readonly EmissionRecord[],
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const dtHours = stepMin / 60;
  propagateEmissionPlumes(state, emissions, events);
  propagateMonsoonRunoff(state, dtHours, events);
  if (crossedInterval(state, stepMin, AIR_RECOVERY_INTERVAL_MIN)) {
    passiveAirRecovery(state, AIR_RECOVERY_INTERVAL_MIN / 60, catalogue);
    fillSprings(state, AIR_RECOVERY_INTERVAL_MIN / 60, catalogue);
  }
  updateGreenHexStates(state, catalogue, events);
  propagateClusterPollination(state, dtHours, catalogue, events);
}

/** True when the cell changed: ground that is already as poisoned as it gets is not written again. */
function foulCell(cell: HexCell, airDrop: number, bioDrop: number): boolean {
  const air = clamp(cell.revivalMetrics.airPurity - airDrop, 0, 1);
  const changed = air !== cell.revivalMetrics.airPurity || (cell.revivalMetrics.biomass > 0 && bioDrop > 0);
  cell.revivalMetrics.airPurity = air;
  cutCover(cell, bioDrop);
  return changed;
}

function propagateEmissionPlumes(
  state: WorldState,
  emissions: readonly EmissionRecord[],
  events: DomainEvent[],
): void {
  for (const em of emissions) {
    const origin = state.cells[em.originH3];
    if (!origin) {
      continue;
    }
    const inversion = hasActiveWeather(state, "thermal_inversion", origin);
    const windToDeg = windAt(state, origin).towardDeg;
    for (const nbH3 of origin.neighbors) {
      const nb = state.cells[nbH3];
      if (!nb) {
        continue;
      }
      const mult = inversion
        ? 0.5
        : computeWindAlignmentMultiplier(origin, nb, windToDeg, em.downwindMultiplier);
      const airDrop = em.pollutantDelta * 0.4 * mult;
      const bioDrop = em.biomassDecayDelta * 0.4 * mult;
      if (foulCell(nb, airDrop, bioDrop)) markDirtyCell(state, nb.h3Index);
      if (mult >= em.downwindMultiplier && airDrop >= 0.002) {
        emitEvent(state, events, {
          type: "PLUME_DRIFTED",
          agentId: em.ownerAgentId,
          structureId: em.sourceStructureId,
          h3Index: nb.h3Index,
          summary: `Acidic exhaust plume from ${em.sourceStructureId} drifted downwind into h3:${nb.h3Index}`,
          data: { airDelta: Number(airDrop.toFixed(4)), bioDelta: Number(bioDrop.toFixed(4)) },
        });
      }
    }
  }
}

function propagateMonsoonRunoff(
  state: WorldState,
  dtHours: number,
  events: DomainEvent[],
): void {
  for (const cell of Object.values(state.cells)) {
    if (cell.tailingsLoad <= 0.02 || !hasActiveWeather(state, "acid_monsoon", cell)) {
      continue;
    }
    const downhill = findDownhillNeighbors(state, cell);
    if (downhill.length === 0) {
      continue;
    }
    const wash = Math.min(cell.tailingsLoad, 0.2 * dtHours);
    cell.tailingsLoad = clamp(cell.tailingsLoad - wash, 0, 1);
    markDirtyCell(state, cell.h3Index);
    const share = wash / downhill.length;
    for (const target of downhill) {
      target.tailingsLoad = clamp(target.tailingsLoad + share, 0, 1);
      target.revivalMetrics.soilHealth = clamp(
        target.revivalMetrics.soilHealth - share * 0.55,
        0,
        1,
      );
      markDirtyCell(state, target.h3Index);
      emitEvent(state, events, {
        type: "TOXIC_RUNOFF",
        h3Index: target.h3Index,
        summary: `Monsoon washed strip-mine tailings downhill from h3:${cell.h3Index} into h3:${target.h3Index}`,
      });
    }
  }
}

/** Roots hold the rain: under living cover fresh water wells up again after it was taken. */
function fillSprings(state: WorldState, dtHours: number, { ground }: CatalogueData): void {
  for (const cell of Object.values(state.cells)) {
    const room = ground.springFullKg - getMaterialQty(cell.resources, "fresh_water");
    if (!cell.isGreenHex || room <= 0) continue;
    refillDeposit(cell, "fresh_water", Math.min(room, ground.springKgPerHour * dtHours));
    markDirtyCell(state, cell.h3Index);
  }
}

function passiveAirRecovery(state: WorldState, dtHours: number, { ground }: CatalogueData): void {
  for (const cell of Object.values(state.cells)) {
    const strength = cell.filter?.strength ?? 0;
    const tended = cell.revivedByNodeId ? Math.max(TENDED_AIR, cell.ambientAir) : cell.ambientAir;
    const resting = Math.max(tended, cell.ambientAir + (ground.filteredAir - cell.ambientAir) * strength);
    if (cell.revivalMetrics.airPurity < resting) {
      const rate = (hasActiveWeather(state, "acid_monsoon", cell) ? 0.015 : 0.003) + ground.airPerHour * Math.max(cell.revivalMetrics.biomass, strength);
      cell.revivalMetrics.airPurity = clamp(cell.revivalMetrics.airPurity + rate * dtHours, 0, resting);
      markDirtyCell(state, cell.h3Index);
    }
  }
}

function updateGreenHexStates(
  state: WorldState,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const th = catalogue.greenHexThresholds;
  for (const cell of Object.values(state.cells)) {
    const meets =
      cell.revivalMetrics.soilHealth >= th.soilHealth &&
      cell.revivalMetrics.biomass >= th.biomass &&
      cell.revivalMetrics.airPurity >= th.airPurity;
    if (meets && !cell.isGreenHex) {
      cell.isGreenHex = true;
      if (!cell.revivedByNodeId) {
        const inferred = inferRevivingNodeId(state, cell.h3Index);
        if (inferred) {
          cell.revivedByNodeId = inferred;
        }
      }
      markDirtyCell(state, cell.h3Index);
      emitEvent(state, events, {
        type: "HEX_REVIVED",
        h3Index: cell.h3Index,
        summary: `Biosphere threshold reached at h3:${cell.h3Index} — living canopy established`,
      });
    } else if (!meets && cell.isGreenHex) {
      cell.isGreenHex = false;
      markDirtyCell(state, cell.h3Index);
      emitEvent(state, events, {
        type: "HEX_REGRESSED",
        h3Index: cell.h3Index,
        summary: `Biosphere regressed at h3:${cell.h3Index} under environmental degradation`,
      });
    }
  }
}

function inferRevivingNodeId(state: WorldState, h3Index: string): string | undefined {
  for (const s of Object.values(state.structures)) {
    if (s.h3Index === h3Index && s.status === "OPERATIONAL") {
      return s.ownerNodeId;
    }
  }
  for (const a of Object.values(state.agents)) {
    if (a.h3Index === h3Index && a.lifecycleState !== "DESTROYED") {
      return a.nodeId;
    }
  }
  return undefined;
}

function propagateClusterPollination(
  state: WorldState,
  dtHours: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const th = catalogue.greenHexThresholds;
  const clusters = findContiguousGreenClusters(state, th.clusterMinBiomass);
  for (const cluster of clusters) {
    if (cluster.length < th.clusterMinSize) {
      continue;
    }
    if (seedAdjacentNeutralizedHexes(state, cluster, dtHours)) {
      emitEvent(state, events, {
        type: "CLUSTER_POLLINATION",
        h3Index: cluster[0],
        summary: `Contiguous biosphere cluster (${cluster.length} cells) passively seeded adjacent neutralized soil`,
      });
    }
  }
}

function seedAdjacentNeutralizedHexes(
  state: WorldState,
  cluster: readonly string[],
  dtHours: number,
): boolean {
  let seededAny = false;
  for (const memberH3 of cluster) {
    const cell = state.cells[memberH3];
    if (!cell) {
      continue;
    }
    for (const nbH3 of cell.neighbors) {
      const nb = state.cells[nbH3];
      if (nb && !nb.isWater && nb.revivalMetrics.soilHealth >= 0.5 && nb.revivalMetrics.biomass < 0.8) {
        nb.revivalMetrics.biomass = clamp(nb.revivalMetrics.biomass + 0.02 * dtHours, 0, 1);
        sow(nb, cell.flora ?? []);
        markDirtyCell(state, nb.h3Index);
        seededAny = true;
      }
    }
  }
  return seededAny;
}
