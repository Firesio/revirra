import {
  computeChassisStats,
  createAgentUnit,
  createInitialWorld,
  windAt,
  type ActiveWorldEvent,
  type AgentUnit,
  type CatalogueData,
  type DomainEvent as KernelDomainEvent,
  type HexCell,
  type HexPoi,
  type WorldState,
} from "@revirra/kernel";
import { coordToH3 } from "./spike-world.ts";
import type {
  DomainEvent,
  HexCellSpec,
  MaterialId,
  SpikeUnitState,
  SpikeWorldState,
  WeatherKind,
} from "./types.ts";

const BASE_MATERIALS_SET: readonly MaterialId[] = [
  "scrap_steel",
  "copper",
  "silicon_waste",
  "aggregate",
  "carbon_slag",
  "precision_parts",
  "neutralizer_chem",
  "fresh_water",
  "bio_sample",
];

/** The spike ground is one small region under one sky. */
const SPIKE_REGION = "832830fffffffff";
const WHOLE_EARTH = { lat: 0, lon: 0, radiusKm: 20_100 } as const;

function computeGridNeighbors(q: number, r: number, cells: Readonly<Record<string, HexCellSpec>>): string[] {
  const offsets: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ];
  const neighbors: string[] = [];
  for (const [dq, dr] of offsets) {
    const h3 = coordToH3(q + dq, r + dr);
    if (cells[h3] !== undefined) neighbors.push(h3);
  }
  return neighbors;
}

function toKernelPoi(cell: HexCellSpec): HexPoi | null {
  if (cell.poi === null) return null;
  return {
    type: cell.poi.type,
    intactCryoCore: cell.poi.intactCryoCore,
    bioSamplesRemaining: cell.poi.bioSamplesRemaining,
    blackBoxId: cell.poi.id,
    blackBoxSummary: cell.poi.blackBoxNote,
    precisionPartsCache: cell.resources.precision_parts,
  };
}

function toKernelCell(cell: HexCellSpec, allCells: Readonly<Record<string, HexCellSpec>>): HexCell {
  return {
    h3Index: cell.h3Index,
    lat: cell.lat,
    lon: cell.lon,
    elevationM: cell.elevationM,
    biome: cell.biome,
    isWater: cell.isWater,
    fordableRuin: cell.fordableRuin,
    neighbors: computeGridNeighbors(cell.q, cell.r, allCells),
    regionH3: SPIKE_REGION,
    ambientAir: cell.revival.airPurity,
    sunlightIndex: cell.sunlightIndex,
    windIndex: cell.windIndex,
    geothermalIndex: cell.geothermalIndex,
    waterAvailability: cell.waterAvailability,
    urbanRuinDensity: cell.urbanRuinDensity,
    poi: toKernelPoi(cell),
    resources: { ...cell.resources },
    groundItems: {},
    revivalMetrics: { ...cell.revival },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: cell.occupiedByUnitId,
    isGreenHex: false,
  };
}

function toKernelAgent(unit: SpikeUnitState, catalogue: CatalogueData): AgentUnit {
  const created = createAgentUnit({
    agentId: unit.unitId,
    serialNumber: unit.serialNumber,
    callsign: unit.callsign,
    sponsorOperatorTag: unit.sponsorOperatorTag,
    modelId: "spike:agent",
    loadout: unit.loadout,
    h3Index: unit.h3Index,
    catalogue,
    orders: {
      hardConstraints: unit.orders.hardConstraints,
      priorities: unit.orders.priorities,
    },
  });
  created.chassis.batteryKwh = unit.batteryKwh;
  created.inventory = { ...unit.inventory };
  return created;
}

function toKernelWeather(spike: SpikeWorldState): ActiveWorldEvent[] {
  return spike.scheduledWeather
    .filter((w) => w.kind !== "clear")
    .map((w) => ({
      eventId: w.id,
      kind: w.kind === "clear" ? "acid_dust_front" : w.kind,
      precursorAtEpochMin: Math.max(0, (w.startHour - w.precursorHours) * 60),
      startedAtEpochMin: w.startHour * 60,
      endsAtEpochMin: (w.startHour + w.durationHours) * 60,
      precursorEmitted: false,
      activeEmitted: false,
      endedEmitted: false,
      warnedUnitIds: [],
      area: WHOLE_EARTH,
    }));
}

export function buildKernelWorldFromSpike(
  spike: SpikeWorldState,
  catalogue: CatalogueData,
): WorldState {
  const cells = spike.hexOrder
    .map((h3) => spike.cells[h3])
    .filter((c): c is HexCellSpec => c !== undefined)
    .map((c) => toKernelCell(c, spike.cells));
  const agents = spike.unitOrder
    .map((id) => spike.units[id])
    .filter((u): u is SpikeUnitState => u !== undefined)
    .map((u) => toKernelAgent(u, catalogue));
  const world = createInitialWorld({
    seed: spike.seed,
    startEpochMin: 0,
    startRealTimeMs: 0,
    cells,
    agents,
    activeEvents: toKernelWeather(spike),
  });
  // The spike pack scripts its own weather; the seeded scheduler stays out of it.
  world.nextFrontAtByRegion = { [SPIKE_REGION]: Number.MAX_SAFE_INTEGER };
  return world;
}

function copyInventory(src: Readonly<Partial<Record<string, number>>>): Partial<Record<MaterialId, number>> {
  const out: Partial<Record<MaterialId, number>> = {};
  for (const mat of BASE_MATERIALS_SET) {
    const qty = src[mat];
    if (qty !== undefined && qty > 0) out[mat] = qty;
  }
  return out;
}

function syncWeatherToSpike(kernel: WorldState, spike: SpikeWorldState): void {
  const epochMin = kernel.clock.epochMin;
  const active = kernel.activeEvents.find(
    (e) => epochMin >= e.startedAtEpochMin && epochMin < e.endsAtEpochMin,
  );
  const precursor = kernel.activeEvents.find(
    (e) => epochMin >= e.precursorAtEpochMin && epochMin < e.startedAtEpochMin,
  );
  const kind: WeatherKind =
    active?.kind === "acid_dust_front" ||
    active?.kind === "acid_monsoon" ||
    active?.kind === "thermal_inversion"
      ? active.kind
      : "clear";
  const home = kernel.cells[spike.hexOrder[0] ?? ""];
  const wind = windAt(kernel, home ?? { lat: 37.8, lon: -122.4 });
  spike.weather = {
    kind,
    activeEventId: active?.eventId ?? null,
    precursorActive: active === undefined && precursor !== undefined,
    solarMultiplier: kind === "acid_dust_front" ? 0.1 : kind === "thermal_inversion" ? 1.3 : 1.0,
    purgeMultiplier: kind === "acid_dust_front" ? 2.0 : 1.0,
    windDeg: Math.round(wind.towardDeg),
    windSpeedMs: Number(wind.speedMs.toFixed(1)),
  };
}

function syncUnitsToSpike(kernel: WorldState, spike: SpikeWorldState, catalogue: CatalogueData): void {
  for (const unitId of spike.unitOrder) {
    const su = spike.units[unitId];
    const ku = kernel.agents[unitId];
    if (su === undefined || ku === undefined) continue;
    su.lifecycleState = ku.lifecycleState === "IN_TRANSIT" ? "ACTIVE" : ku.lifecycleState;
    su.h3Index = ku.h3Index;
    su.batteryKwh = ku.chassis.batteryKwh;
    su.hullPct = ku.chassis.hullPct;
    su.inventory = copyInventory(ku.inventory);
    su.cargoKg = computeChassisStats(ku, catalogue).cargoMassKg;
    su.nvramLog = ku.nvramLog;
    su.standingOrders = ku.standingOrders.map((r) => ({
      id: r.id,
      condition: r.condition,
      action: r.actions.map((a) => a.tool).join(";"),
    }));
    su.rfInbox = ku.rfInboxBuffer.map((p) => ({
      id: p.packetId,
      senderUnitId: p.fromAgentId,
      senderCallsign: p.fromCallsign,
      scope: p.scope,
      channel: p.channel,
      text: p.message,
      sentAtHour: p.epochMin / 60,
    }));
  }
}

export function syncKernelToSpikeState(kernel: WorldState, spike: SpikeWorldState, catalogue: CatalogueData): void {
  spike.subtick = kernel.clock.subtickCount;
  spike.rngState = kernel.rngState;
  syncWeatherToSpike(kernel, spike);
  syncUnitsToSpike(kernel, spike, catalogue);
  for (const h3 of spike.hexOrder) {
    const sc = spike.cells[h3];
    const kc = kernel.cells[h3];
    if (sc === undefined || kc === undefined) continue;
    sc.resources = copyInventory(kc.resources);
    sc.revival = { ...kc.revivalMetrics };
    sc.occupiedByUnitId = kc.occupiedByUnitId;
    if (sc.poi !== null && kc.poi !== null) {
      sc.poi.intactCryoCore = kc.poi.intactCryoCore;
      sc.poi.bioSamplesRemaining = kc.poi.bioSamplesRemaining;
    }
  }
  spike.structures = {};
  for (const [id, st] of Object.entries(kernel.structures)) {
    spike.structures[id] = {
      structureId: st.structureId,
      template: st.template,
      ownerUnitId: st.ownerAgentId,
      h3Index: st.h3Index,
      status: st.status,
      integrityPct: st.integrityPct,
      locked: st.locked,
      burnRate: (st.throttlePct ?? 100) / 100,
      storedKwh: st.storedKwh,
      capacityKwh: 80,
      inventory: copyInventory(st.storageInventory),
    };
  }
}

/** Charts the ground under a unit and whatever it has just scanned. */
export function chartCells(spike: SpikeWorldState, unitId: string, scanned: readonly string[]): void {
  const here = spike.units[unitId]?.h3Index;
  for (const h3 of here === undefined ? scanned : [here, ...scanned]) {
    const cell = spike.cells[h3];
    if (cell !== undefined) cell.discoveredBy ??= unitId;
  }
}

export function mapKernelEvent(evt: KernelDomainEvent, subtick: number): DomainEvent {
  return {
    subtick,
    hour: evt.epochMin / 60,
    kind: evt.type === "CARGO_TRANSFERRED" ? "TRADE_TRANSFER" : evt.type,
    unitId: evt.agentId,
    targetId: evt.targetAgentId ?? evt.structureId,
    h3Index: evt.h3Index,
    detail: { summary: evt.summary, ...(evt.data ?? {}) },
  };
}
