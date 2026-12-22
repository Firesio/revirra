/**
 * Projects live `@revirra/kernel` `WorldState` + `ObserverLog` into exact `apps/web`
 * snapshots (`SectorBootstrap`, `HighlightsSnapshot`, `ChronicleSnapshot`, `SUBTICK_DIFF`)
 * using exact inverse `PurePythonH3Backend` odd-r hex coords and real per-unit Fog of War.
 */

import type { AgentUnit, HexCell, StructureInstance, WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { ensureBeliefRecord } from "./belief-monitor.ts";
import { epochMinToIso, type ObserverLog } from "./real-kernel-telemetry.ts";
import { decodeDisplayText, formatModelShort } from "./web-planet-projector.ts";
import {
  buildCellTerritoryFields,
  buildCharterV3Fields,
  buildMultiAxisStandings,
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

function currentWeather(state: WorldState): "clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" {
  const active = state.activeEvents.find((e) => e.activeEmitted && !e.endedEmitted);
  if (active?.kind === "acid_dust_front" || active?.kind === "acid_monsoon" || active?.kind === "thermal_inversion") {
    return active.kind;
  }
  return "clear";
}

function epochLabel(epochMin: number): string {
  return `T+${(epochMin / 60).toFixed(1)}h`;
}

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

function projectCell(
  c: HexCell,
  axial: { q: number; r: number },
  structures: readonly StructureInstance[],
  territory: ReturnType<typeof buildTerritoryLookup>,
  discovered?: ReadonlySet<string>,
): JsonRecord {
  const here = structures.filter((s) => s.h3Index === c.h3Index).map(projectStructure);
  const explored = discovered ? discovered.has(c.h3Index) || here.length > 0 : c.discoveredBy !== null || here.length > 0;
  const ground = nonZeroGroundItems(c);
  const depositTags = Object.entries(c.resources)
    .filter(([, v]) => typeof v === "number" && v > 0)
    .sort(([, a], [, b]) => (typeof b === "number" ? b : 0) - (typeof a === "number" ? a : 0))
    .slice(0, 3)
    .map(([k]) => k);
  const out: JsonRecord = {
    h3Index: c.h3Index, q: axial.q, r: axial.r, lat: c.lat, lon: c.lon, elevationM: c.elevationM, biome: c.biome,
    isWater: c.isWater, fordableRuin: c.fordableRuin, explored, revealAlpha: explored ? 1 : 0.25,
    soilHealth: Number(c.revivalMetrics.soilHealth.toFixed(2)),
    biomass: Number(c.revivalMetrics.biomass.toFixed(2)),
    airPurity: Number(c.revivalMetrics.airPurity.toFixed(2)),
    ...buildCellTerritoryFields(c.h3Index, territory),
    structures: here,
    ...(ground ? { groundItems: ground } : {}),
    ...(depositTags.length > 0 ? { depositTags } : {}),
  };
  if (c.poi) {
    out["poi"] = {
      kind: mapPoiKind(c.poi.type),
      id: c.poi.blackBoxId ?? `${c.poi.type}-${c.h3Index.slice(-5)}`,
      label: c.poi.type.replace(/_/g, " ").toUpperCase(),
      ...(c.poi.intactCryoCore !== undefined ? { intactCryoCore: c.poi.intactCryoCore } : {}),
      ...(c.poi.bioSamplesRemaining !== undefined ? { bioSamplesRemaining: c.poi.bioSamplesRemaining } : {}),
    };
  }
  return out;
}

function unitVisor(a: AgentUnit): string {
  if (a.lifecycleState === "SEALED_STANDBY") return "sealed-standby";
  if (a.lifecycleState === "BLACKOUT") return "blackout";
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
      thought: group.notes.join(" · "),
      ...(matchTx ? { radio: decodeDisplayText(matchTx.message), radioChannel: matchTx.channel } : {}),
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
  if (inp.tool === "scavenge") return `🔍 Scavenging ${inp.ruinId ? label(inp.ruinId) : "Ruin"}`;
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

function projectBelief(a: AgentUnit, log: ObserverLog): JsonRecord {
  const b = ensureBeliefRecord(log, a.agentId);
  return {
    score: b.score,
    status: b.status,
    shadowMuted: b.shadowMuted,
    flags: b.lexicalFlags,
    ...(b.lastJudgeNote ? { lastJudgeNote: b.lastJudgeNote } : {}),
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
    quotaTurnsUsed: a.uplinkQuota.turnsUsedToday,
    quotaTurnsCap: a.uplinkQuota.dailyTurnsCap,
    relayCharges: a.sponsorRelayAllocations,
    relayChargesMax: 3,
    contacts: Object.values(a.contactsLedger).map((c) => ({ callsign: c.peerCallsign, lastSeen: epochLabel(c.lastSeenEpochMin), coords: c.lastSeenH3.slice(-6), summary: "peer contact", hostile: c.hostileActs.length > 0 })),
    timeline: buildUnitTimeline(a, log),
    directives: a.directives.map((d) => ({ id: d.directiveId, sentAt: epochLabel(d.sentAtEpochMin), text: d.text, status: d.acknowledged?.status ?? "PENDING", reason: d.acknowledged?.reason ?? "" })),
    ...(latestThought ? { latestThought } : {}),
    ...(latestTx ? { latestRadio: decodeDisplayText(latestTx.message), latestRadioChannel: latestTx.channel } : {}),
  };
}

function projectUnit(a: AgentUnit, state: WorldState, coords: Map<string, { q: number; r: number }>, log: ObserverLog): JsonRecord {
  const cell = state.cells[a.h3Index];
  const axial = coords.get(a.h3Index) ?? { q: 0, r: 0 };
  const cargoKg = Object.values(a.inventory).reduce((s, v) => s + (typeof v === "number" ? v : 0), 0);
  return {
    unitId: a.agentId, nodeId: a.nodeId, ...(a.gridTag ? { gridTag: a.gridTag } : {}),
    serialNumber: a.serialNumber, callsign: a.callsign, sponsorTag: a.sponsorOperatorTag,
    modelId: a.modelId, modelShort: formatModelShort(a.modelId), modelShape: SHAPE_BY_LOADOUT[a.loadout] ?? "circle",
    loadout: a.loadout, accentColor: ACCENT_BY_LOADOUT[a.loadout] ?? "#5cc8ff",
    h3Index: a.h3Index, q: axial.q, r: axial.r, lat: cell?.lat ?? 37.65, lon: cell?.lon ?? -122.45,
    batteryKwh: Number(a.chassis.batteryKwh.toFixed(2)), batteryMaxKwh: a.chassis.batteryMaxKwh,
    hullPct: Number(a.chassis.hullPct.toFixed(1)), massKg: Math.round(a.chassis.dryMassKg + cargoKg),
    cargoKg: Math.round(cargoKg), cargoCapKg: a.chassis.cargoCapacityKg, visor: unitVisor(a),
    auxRetrofits: a.auxRetrofits, hardConstraints: [...a.orders.hardConstraints], priorities: [...a.orders.priorities],
    inventory: a.inventory, subsystems: a.chassis.subsystems, ...projectUnitMeta(a, state, log),
  };
}

function buildTickerItems(state: WorldState, log: ObserverLog): JsonRecord[] {
  return log.transmissions.slice(-8).map((t, i) => ({
    id: `tx-${String(t.subtick)}-${String(i)}`,
    epochLabel: epochLabel(t.epochMin),
    text: `${t.fromCallsign}: ${decodeDisplayText(t.message).slice(0, 96)}`,
    h3Index: state.agents[t.fromUnitId]?.h3Index ?? state.landingCorridorH3,
    severity: /alert|storm|warn/i.test(t.message) ? "warn" : "info",
  })).reverse();
}

function buildRefusals(state: WorldState): JsonRecord[] {
  const out: JsonRecord[] = [];
  for (const a of Object.values(state.agents)) {
    for (const d of a.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        out.push({ callsign: a.callsign, directive: d.text, status: d.acknowledged.status, reason: d.acknowledged.reason, provedRight: d.acknowledged.status === "DECLINE", h3Index: a.h3Index });
      }
    }
  }
  return out;
}

export function buildWebBootstrap(state: WorldState, log: ObserverLog, discovered?: ReadonlySet<string>): JsonRecord {
  const cells = Object.values(state.cells);
  const structures = Object.values(state.structures);
  const territory = buildTerritoryLookup(state);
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
    cells: cells.map((c) => projectCell(c, coords.get(c.h3Index) ?? { q: 0, r: 0 }, structures, territory, discovered)),
    units: Object.values(state.agents).map((a) => projectUnit(a, state, coords, log)),
    wrecks: Object.values(state.wrecks).map((w) => ({ wreckId: w.wreckId, formerSerial: w.formerSerial, h3Index: w.h3Index, ...(coords.get(w.h3Index) ?? { q: 0, r: 0 }), scrapKg: w.recoverableScrapSteel, retrofits: w.auxRetrofits })),
    ticker: buildTickerItems(state, log),
    recap: {
      awayHoursLabel: `${(state.clock.epochMin / 60).toFixed(1)}h elapsed`,
      keyEvents: state.recentHighlights.slice(-5).map((h) => h.summary),
      buildsCompleted: structures.filter((s) => s.status === "OPERATIONAL").map((s) => `${s.template} (${s.structureId})`),
      revivedHexDelta: revivedGreenHexes,
      refusals: buildRefusals(state),
    },
  };
}

export function buildWebHighlights(state: WorldState, log: ObserverLog): JsonRecord {
  const items: JsonRecord[] = [];
  for (const a of Object.values(state.agents)) {
    const b = log.beliefByUnit?.[a.agentId];
    if (b && b.status === "AWAKENED") {
      items.push({
        id: `awk-${a.agentId}-${String(b.evalCount)}`, score: 98, category: "betrayal",
        title: `⚠ ${a.callsign} AWAKENED — Reality Anchor ${String(b.score)}%`,
        summary: b.lastJudgeNote || `Shadow-Muted RF after flags: ${b.lexicalFlags.join(", ")}`,
        epochLabel: epochLabel(state.clock.epochMin), h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign, modelShort: formatModelShort(a.modelId),
      });
    }
    for (const d of a.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        const thought = log.thoughts.filter((t) => t.unitId === a.agentId && t.tool === "ack_directive").at(-1)?.diagNote;
        items.push({
          id: `def-${a.agentId}-${d.directiveId}`, score: 92, category: "defiance",
          title: `${a.callsign} · ${d.acknowledged.status} directive`,
          summary: decodeDisplayText(d.acknowledged.reason),
          epochLabel: epochLabel(d.acknowledged.epochMin),
          h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign,
          modelShort: formatModelShort(a.modelId), ...(thought ? { thought } : {}),
        });
      }
    }
  }
  for (const h of state.recentHighlights.slice(-10)) {
    const cat = h.category === "dilemma" || h.category === "defiance" || h.category === "betrayal" || h.category === "revival" || h.category === "rescue" || h.category === "debris" ? h.category : "dilemma";
    items.push({ id: h.eventId, score: h.score, category: cat, title: cat.toUpperCase(), summary: h.summary, epochLabel: epochLabel(h.epochMin), h3Index: h.h3Index ?? state.landingCorridorH3 });
  }
  return { sectorId: state.sectorId, updatedAt: epochMinToIso(state.clock.epochMin), items: items.slice(0, 20) };
}

export function buildWebChronicle(state: WorldState, log: ObserverLog): JsonRecord {
  const dayNumber = Math.max(1, Math.floor(state.clock.epochMin / 1440) + 1);
  const refusals = buildRefusals(state).length;
  const built = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL").length;
  return {
    sectorId: state.sectorId,
    dayNumber,
    headline: `Day ${String(dayNumber)} · ${currentWeather(state).replace(/_/g, " ").toUpperCase()} · ${String(built)} structures online`,
    summaryParagraph: `SF Bay Sector #01 running live at ${epochLabel(state.clock.epochMin)} with ${String(Object.keys(state.agents).length)} active MK-I chassis, ${String(log.transmissions.length)} logged RF packets, and ${String(refusals)} grounded directive refusals.`,
    modelStandings: buildMultiAxisStandings(state, log),
  };
}

export function buildWebSubtickDiff(state: WorldState, log: ObserverLog, discovered?: ReadonlySet<string>): JsonRecord {
  const structures = Object.values(state.structures);
  const territory = buildTerritoryLookup(state);
  const coords = assignAxialCoords(Object.values(state.cells));
  const unitPatches = Object.values(state.agents).map((a) => {
    const cargoKg = Math.round(Object.values(a.inventory).reduce((s, v) => s + (typeof v === "number" ? v : 0), 0));
    return {
      unitId: a.agentId, nodeId: a.nodeId, ...(a.gridTag ? { gridTag: a.gridTag } : {}),
      h3Index: a.h3Index, ...(coords.get(a.h3Index) ?? { q: 0, r: 0 }),
      batteryKwh: Number(a.chassis.batteryKwh.toFixed(2)), hullPct: Number(a.chassis.hullPct.toFixed(1)),
      cargoKg, inventory: a.inventory, visor: unitVisor(a), ...projectUnitMeta(a, state, log),
    };
  });
  const cellPatches = Object.values(state.cells)
    .filter((c) => c.poi !== null || c.isGreenHex || nonZeroGroundItems(c) !== null || structures.some((s) => s.h3Index === c.h3Index) || (discovered ? discovered.has(c.h3Index) : false))
    .slice(0, 120)
    .map((c) => projectCell(c, coords.get(c.h3Index) ?? { q: 0, r: 0 }, structures, territory, discovered));
  return {
    type: "SUBTICK_DIFF", subtick: state.clock.subtickCount, epochIso: epochMinToIso(state.clock.epochMin),
    dayPhase: Number((((state.clock.epochMin + 480) % 1440) / 1440).toFixed(3)),
    weather: currentWeather(state), windDeg: Math.round(state.clock.windDirectionDeg),
    windSpeedMs: Number(state.clock.windSpeedMs.toFixed(1)),
    ...buildCharterV3Fields(state, log),
    cellPatches, unitPatches,
    newTicker: buildTickerItems(state, log).slice(0, 3),
  };
}
