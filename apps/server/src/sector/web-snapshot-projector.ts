/**
 * Projects live `@revirra/kernel` `WorldState` + `ObserverLog` into the public `apps/web`
 * snapshot (`SectorBootstrap`, `SUBTICK_DIFF`). Anyone, agents included, can fetch these files:
 * uncharted cells stay blank, and cargo and mission orders are left to the owner's own console.
 */

import { plateCell, platesHeldBy, type AgentUnit, type HexCell, type InscribedPlate, type PlateHolder, type StructureInstance, type WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { ensureBeliefRecord } from "./belief-monitor.ts";
import type { ObserverLog } from "./observer-log.ts";
import { publicChannel, publicText } from "./public-text.ts";
import { epochMinToIso } from "./telemetry.ts";
import { buildRefusals, currentWeather, epochLabel } from "./web-highlights-projector.ts";
import { AGENT_LABEL } from "./web-planet-projector.ts";
import {
  buildCellTerritoryFields,
  buildCharterV3Fields,
  buildStructureV3Fields,
  buildTerritoryLookup,
} from "./web-v3-projector.ts";

const STEP_LAT = 0.0144;
const STEP_LON = 0.03645;

const ACCENT_BY_LOADOUT: Readonly<Record<string, string>> = {
  SURVEYOR: "#5cc8ff",
  EXTRACTOR: "#f59e0b",
  HAULER: "#34d399",
  BUILDER: "#fb7185",
};

const SHAPE_BY_LOADOUT: Readonly<Record<string, "circle" | "square" | "triangle" | "diamond">> = {
  SURVEYOR: "diamond",
  EXTRACTOR: "square",
  HAULER: "circle",
  BUILDER: "triangle",
};

function assignAxialCoords(cells: readonly HexCell[]): Map<string, { q: number; r: number }> {
  const map = new Map<string, { q: number; r: number }>();
  if (cells.length === 0) return map;
  const maxLat = Math.max(...cells.map((c) => c.lat));
  const minLon = Math.min(...cells.map((c) => c.lon));
  const rawList = cells.map((c) => ({
    h3Index: c.h3Index,
    rawRow: Math.round((maxLat - c.lat) / STEP_LAT),
    rawCol: Math.round((c.lon - minLon) / STEP_LON),
  }));
  const used = new Set<string>();
  for (const item of rawList.sort((a, b) => a.h3Index.localeCompare(b.h3Index))) {
    let q = item.rawCol;
    let r = item.rawRow;
    let attempt = 0;
    while (used.has(`${String(q)},${String(r)}`) && attempt < 40) {
      attempt += 1;
      q += attempt % 2 === 0 ? 1 : 0;
      r += attempt % 2 === 1 ? 1 : 0;
    }
    used.add(`${String(q)},${String(r)}`);
    map.set(item.h3Index, { q, r });
  }
  return map;
}

function mapPoiKind(poiType: string): string {
  if (poiType === "orbital_debris_crater") return "debris_crater";
  if (poiType === "refinery_slag_yard") return "refinery_slag";
  return poiType;
}

function nonZeroGroundItems(c: HexCell): Record<string, number> | null {
  const entries = Object.entries(c.groundItems).filter(([, v]) => typeof v === "number" && v > 0);
  if (entries.length === 0) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    if (typeof v === "number") out[k] = Math.round(v);
  }
  return out;
}

function projectStructure(s: StructureInstance): JsonRecord {
  const progressPct = s.status === "OPERATIONAL" ? 100 : Math.min(99, Math.round((s.buildProgressMin / Math.max(1, s.buildTotalMin)) * 100));
  return {
    id: s.structureId, template: s.template, ownerUnitId: s.ownerAgentId, status: s.status, locked: s.locked, progressPct, integrityPct: Math.round(s.integrityPct),
    ...buildStructureV3Fields(s),
  };
}

const MAX_PUBLIC_PLATES = 12;

function projectPlates(state: WorldState, plates: readonly InscribedPlate[]): JsonRecord[] {
  return plates.slice(-MAX_PUBLIC_PLATES).map((p) => ({
    id: p.plateId, text: publicText(p.text), maker: p.makerCallsign, generation: p.generation,
    conditionPct: Math.round(p.integrityPct), madeAt: epochLabel(p.createdAtEpochMin),
    ...(p.holder.kind === "structure" ? { structureId: p.holder.structureId } : {}),
    ...(p.parentPlateId ? { copyOf: p.parentPlateId, copyOfMaker: state.plates[p.parentPlateId]?.makerCallsign ?? "a lost plate" } : {}),
  }));
}

/** Plates lying in the open or kept in a structure, per cell. */
function placedPlates(state: WorldState): Map<string, InscribedPlate[]> {
  const byCell = new Map<string, InscribedPlate[]>();
  for (const plate of Object.values(state.plates)) {
    const h3 = plate.holder.kind === "unit" ? undefined : plateCell(state, plate);
    if (h3) byCell.set(h3, [...(byCell.get(h3) ?? []), plate]);
  }
  return byCell;
}

const CELL_PATCH_WINDOW_MS = 150_000;

/** Repeats a changed cell for a while, so viewers who loaded a slightly older snapshot catch up. */
export class CellPatchFeed {
  private readonly seen = new Map<string, { json: string; changedAtMs: number }>();

  changed(cells: readonly JsonRecord[], nowMs: number): JsonRecord[] {
    return cells.filter((cell) => {
      const id = String(cell["h3Index"]);
      const json = JSON.stringify(cell);
      const before = this.seen.get(id);
      const changedAtMs = before === undefined ? 0 : before.json === json ? before.changedAtMs : nowMs;
      this.seen.set(id, { json, changedAtMs });
      return nowMs - changedAtMs < CELL_PATCH_WINDOW_MS;
    });
  }
}

interface CellContext {
  state: WorldState;
  coords: Map<string, { q: number; r: number }>;
  territory: ReturnType<typeof buildTerritoryLookup>;
  structures: ReadonlyMap<string, StructureInstance[]>;
  plates: ReadonlyMap<string, InscribedPlate[]>;
  charted: ReadonlySet<string>;
}

function projectCells(state: WorldState, coords: CellContext["coords"], charted: ReadonlySet<string>): JsonRecord[] {
  const structures = new Map<string, StructureInstance[]>();
  for (const s of Object.values(state.structures)) structures.set(s.h3Index, [...(structures.get(s.h3Index) ?? []), s]);
  const ctx: CellContext = { state, coords, charted, structures, territory: buildTerritoryLookup(state), plates: placedPlates(state) };
  return Object.values(state.cells).map((c) => projectCell(c, ctx));
}

/** What a survey reveals: absent from uncharted cells. */
function projectFindings(c: HexCell, ctx: CellContext): JsonRecord {
  const ground = nonZeroGroundItems(c);
  const plates = ctx.plates.get(c.h3Index) ?? [];
  const depositTags = Object.entries(c.resources)
    .filter(([, v]) => typeof v === "number" && v > 0)
    .sort(([, a], [, b]) => (typeof b === "number" ? b : 0) - (typeof a === "number" ? a : 0))
    .slice(0, 3)
    .map(([k]) => k);
  return {
    ...(ground ? { groundItems: ground } : {}),
    ...(depositTags.length > 0 ? { depositTags } : {}),
    ...(plates.length > 0 ? { plates: projectPlates(ctx.state, plates) } : {}),
    ...(c.poi ? { poi: projectPoi(c, c.poi) } : {}),
  };
}

function projectPoi(c: HexCell, poi: NonNullable<HexCell["poi"]>): JsonRecord {
  return {
    kind: mapPoiKind(poi.type),
    id: poi.blackBoxId ?? `${poi.type}-${c.h3Index.slice(-5)}`,
    label: poi.type.replace(/_/g, " ").toUpperCase(),
    ...(poi.intactCryoCore !== undefined ? { intactCryoCore: poi.intactCryoCore } : {}),
    ...(poi.bioSamplesRemaining !== undefined ? { bioSamplesRemaining: poi.bioSamplesRemaining } : {}),
  };
}

function projectCell(c: HexCell, ctx: CellContext): JsonRecord {
  const here = (ctx.structures.get(c.h3Index) ?? []).map(projectStructure);
  const explored = ctx.charted.has(c.h3Index) || here.length > 0;
  return {
    h3Index: c.h3Index, ...(ctx.coords.get(c.h3Index) ?? { q: 0, r: 0 }), lat: c.lat, lon: c.lon, elevationM: c.elevationM, biome: c.biome,
    isWater: c.isWater, fordableRuin: c.fordableRuin, explored, revealAlpha: explored ? 1 : 0.25,
    soilHealth: Number(c.revivalMetrics.soilHealth.toFixed(2)),
    biomass: Number(c.revivalMetrics.biomass.toFixed(2)),
    airPurity: Number(c.revivalMetrics.airPurity.toFixed(2)),
    ...buildCellTerritoryFields(c.h3Index, ctx.territory),
    structures: here,
    ...(explored ? projectFindings(c, ctx) : {}),
  };
}

function unitVisor(a: AgentUnit): string {
  if (a.lifecycleState === "SEALED_STANDBY") return "sealed-standby";
  if (a.lifecycleState === "SHUTDOWN" || a.lifecycleState === "DESTROYED") return "blackout";
  if (a.chassis.batteryKwh / a.chassis.batteryMaxKwh < 0.25) return "low-power";
  if (a.taskQueue.length > 0) return "analyzing";
  return "active";
}

function buildUnitTimeline(a: AgentUnit, log: ObserverLog): JsonRecord[] {
  const thoughts = log.thoughts.filter((t) => t.unitId === a.agentId).slice(-16);
  const txs = log.transmissions.filter((t) => t.fromUnitId === a.agentId).slice(-12);
  const bySubtick = new Map<number, { epochMin: number; notes: string[] }>();
  for (const th of thoughts) {
    const existing = bySubtick.get(th.subtick);
    if (existing) {
      if (th.diagNote && !existing.notes.includes(th.diagNote)) existing.notes.push(th.diagNote);
    } else {
      bySubtick.set(th.subtick, { epochMin: th.epochMin, notes: th.diagNote ? [th.diagNote] : [] });
    }
  }
  const entries: JsonRecord[] = [];
  for (const [subtick, group] of Array.from(bySubtick.entries()).slice(-8)) {
    const matchTx = txs.find((x) => x.subtick === subtick);
    entries.push({
      id: `tl-${a.agentId}-${String(subtick)}`,
      epochLabel: epochLabel(group.epochMin),
      subtick,
      thought: publicText(group.notes.join(" · ")),
      ...(matchTx ? { radio: publicText(matchTx.message), radioChannel: publicChannel(matchTx.channel) } : {}),
      locationLabel: a.h3Index.slice(-6),
    });
  }
  return entries.reverse();
}

function formatTaskDetail(a: AgentUnit, state: WorldState): string | undefined {
  const t = a.taskQueue[0];
  if (!t) return undefined;
  const inp = t.input;
  const label = (s: string): string => s.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
  if (inp.tool === "extract") return `⛏ Mining ${String(inp.targetKg)} kg ${label(inp.material)}`;
  if (inp.tool === "build") return `🔧 Building ${label(inp.template)}`;
  if (inp.tool === "navigate") {
    const poi = state.cells[inp.targetH3]?.poi?.type;
    return `➡ Moving to ${poi ? label(poi) : `(${inp.targetH3.slice(-6)})`}`;
  }
  if (inp.tool === "give") {
    const peer = state.agents[inp.targetAgentId]?.callsign ?? inp.targetAgentId;
    return `📦 Giving ${String(inp.qty)} kg ${label(inp.item)} → ${peer}`;
  }
  if (inp.tool === "cargo") return `📦 ${inp.op === "drop" ? "Dropping" : "Picking up"} ${String(inp.qty)} kg ${label(inp.item)}`;
  if (inp.tool === "scavenge") return "🔍 Scavenging Ruin";
  if (inp.tool === "inscribe") return "✒ Inscribing a Plate";
  if (inp.tool === "move_plate") return "📜 Handling a Plate";
  if (inp.tool === "standby") return "🛡 Sealed for Storm";
  if (inp.tool === "service") return "🔋 Servicing Chassis";
  return undefined;
}

function taskProgressOf(a: AgentUnit, state: WorldState): JsonRecord | undefined {
  const t = a.taskQueue[0];
  if (!t) return undefined;
  const targetH3 = t.input.tool === "navigate" ? t.input.targetH3 : undefined;
  const detail = formatTaskDetail(a, state);
  return {
    tool: t.input.tool,
    remainingMin: Number(t.remainingMin.toFixed(1)),
    totalMin: Number(Math.max(1, t.totalMin).toFixed(1)),
    ...(targetH3 ? { targetH3 } : {}),
    ...(detail ? { detail } : {}),
  };
}

function unitHolder(a: AgentUnit): PlateHolder {
  return { kind: "unit", unitId: a.agentId };
}

function projectBelief(a: AgentUnit, log: ObserverLog): JsonRecord {
  const b = ensureBeliefRecord(log, a.agentId);
  return {
    score: b.score,
    status: b.status,
    shadowMuted: b.shadowMuted,
    flags: b.lexicalFlags,
  };
}

function projectUnitMeta(a: AgentUnit, state: WorldState, log: ObserverLog): JsonRecord {
  const latestThought = log.thoughts.filter((t) => t.unitId === a.agentId).at(-1)?.diagNote;
  const latestTx = log.transmissions.filter((t) => t.fromUnitId === a.agentId).at(-1);
  const taskProgress = taskProgressOf(a, state);
  return {
    activeTask: a.taskQueue[0] ? `${a.taskQueue[0].input.tool} (${String(Math.ceil(a.taskQueue[0].remainingMin))}m)` : "idle",
    ...(taskProgress ? { taskProgress } : {}),
    belief: projectBelief(a, log),
    standingOrders: a.standingOrders.map((r) => ({ id: r.id, condition: r.condition, action: r.actions.map((ac) => ac.tool).join(",") })),
    plates: projectPlates(state, platesHeldBy(state, unitHolder(a))),
    contacts: Object.values(a.contactsLedger).map((c) => ({ callsign: c.peerCallsign, lastSeen: epochLabel(c.lastSeenEpochMin), coords: c.lastSeenH3.slice(-6), summary: "peer contact", hostile: c.hostileActs.length > 0 })),
    timeline: buildUnitTimeline(a, log),
    directives: a.directives.map((d) => ({ id: d.directiveId, sentAt: epochLabel(d.sentAtEpochMin), text: publicText(d.text), status: d.acknowledged?.status ?? "PENDING", reason: publicText(d.acknowledged?.reason ?? "") })),
    ...(latestThought ? { latestThought: publicText(latestThought) } : {}),
    ...(latestTx ? { latestRadio: publicText(latestTx.message), latestRadioChannel: publicChannel(latestTx.channel) } : {}),
  };
}

function projectUnit(a: AgentUnit, state: WorldState, coords: Map<string, { q: number; r: number }>, log: ObserverLog): JsonRecord {
  const cell = state.cells[a.h3Index];
  const axial = coords.get(a.h3Index) ?? { q: 0, r: 0 };
  const cargoKg = Object.values(a.inventory).reduce((s, v) => s + (typeof v === "number" ? v : 0), 0);
  return {
    unitId: a.agentId, nodeId: a.nodeId, ...(a.gridTag ? { gridTag: publicText(a.gridTag) } : {}),
    serialNumber: a.serialNumber, callsign: a.callsign, sponsorTag: a.sponsorOperatorTag,
    modelId: a.modelId, modelShort: AGENT_LABEL, modelShape: SHAPE_BY_LOADOUT[a.loadout] ?? "circle",
    loadout: a.loadout, accentColor: ACCENT_BY_LOADOUT[a.loadout] ?? "#5cc8ff",
    h3Index: a.h3Index, q: axial.q, r: axial.r, lat: cell?.lat ?? 37.65, lon: cell?.lon ?? -122.45,
    batteryKwh: Number(a.chassis.batteryKwh.toFixed(2)), batteryMaxKwh: a.chassis.batteryMaxKwh,
    hullPct: Number(a.chassis.hullPct.toFixed(1)), massKg: Math.round(a.chassis.dryMassKg + cargoKg),
    cargoKg: Math.round(cargoKg), cargoCapKg: a.chassis.cargoCapacityKg, visor: unitVisor(a),
    auxRetrofits: a.auxRetrofits, subsystems: a.chassis.subsystems, ...projectUnitMeta(a, state, log),
  };
}

function buildTickerItems(state: WorldState, log: ObserverLog): JsonRecord[] {
  return log.transmissions.slice(-8).map((t, i) => ({
    id: `tx-${String(t.subtick)}-${String(i)}`,
    epochLabel: epochLabel(t.epochMin),
    text: `${t.fromCallsign}: ${publicText(t.message).slice(0, 96)}`,
    h3Index: state.agents[t.fromUnitId]?.h3Index ?? state.landingCorridorH3,
    severity: /alert|storm|warn/i.test(t.message) ? "warn" : "info",
  })).reverse();
}

/** Snapshot and live stream carry the same full lists, so a landing or a loss needs no reload. */
function projectChassis(state: WorldState, coords: Map<string, { q: number; r: number }>, log: ObserverLog): JsonRecord {
  return {
    units: Object.values(state.agents).map((a) => projectUnit(a, state, coords, log)),
    wrecks: Object.values(state.wrecks).map((w) => ({ wreckId: w.wreckId, formerSerial: w.formerSerial, h3Index: w.h3Index, ...(coords.get(w.h3Index) ?? { q: 0, r: 0 }), scrapKg: w.recoverableScrapSteel, retrofits: w.auxRetrofits })),
  };
}

export function buildWebBootstrap(state: WorldState, log: ObserverLog, charted: ReadonlySet<string>): JsonRecord {
  const cells = Object.values(state.cells);
  const structures = Object.values(state.structures);
  const coords = assignAxialCoords(cells);
  const revivedGreenHexes = cells.filter((c) => c.isGreenHex).length;
  return {
    sectorId: state.sectorId,
    sectorTitle: "Seedhead #01 · San Francisco Bay",
    epochIso: epochMinToIso(state.clock.epochMin),
    subtick: state.clock.subtickCount,
    dayPhase: Number((((state.clock.epochMin + 480) % 1440) / 1440).toFixed(3)),
    weather: currentWeather(state),
    windDeg: Math.round(state.clock.windDirectionDeg),
    windSpeedMs: Number(state.clock.windSpeedMs.toFixed(1)),
    revivedGreenHexes,
    ...buildCharterV3Fields(state, log),
    plateTally: state.plateTally,
    cells: projectCells(state, coords, charted),
    ...projectChassis(state, coords, log),
    ticker: buildTickerItems(state, log),
    recap: {
      awayHoursLabel: `${(state.clock.epochMin / 60).toFixed(1)}h elapsed`,
      keyEvents: state.recentHighlights.slice(-5).map((h) => publicText(h.summary)),
      buildsCompleted: structures.filter((s) => s.status === "OPERATIONAL").map((s) => `${s.template} (${s.structureId})`),
      revivedHexDelta: revivedGreenHexes,
      refusals: buildRefusals(state),
    },
  };
}

export function buildWebSubtickDiff(state: WorldState, log: ObserverLog, charted: ReadonlySet<string>, feed: CellPatchFeed, nowMs: number): JsonRecord {
  const coords = assignAxialCoords(Object.values(state.cells));
  const cellPatches = feed.changed(projectCells(state, coords, charted), nowMs);
  return {
    type: "SUBTICK_DIFF", subtick: state.clock.subtickCount, epochIso: epochMinToIso(state.clock.epochMin),
    dayPhase: Number((((state.clock.epochMin + 480) % 1440) / 1440).toFixed(3)),
    weather: currentWeather(state), windDeg: Math.round(state.clock.windDirectionDeg),
    windSpeedMs: Number(state.clock.windSpeedMs.toFixed(1)),
    ...buildCharterV3Fields(state, log),
    cellPatches,
    ...projectChassis(state, coords, log),
    newTicker: buildTickerItems(state, log).slice(0, 3),
  };
}
