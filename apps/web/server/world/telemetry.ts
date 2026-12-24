/**
 * Agent-facing telemetry. The first reading of a chassis is complete; later ones carry the
 * status line plus only the sections that changed since the agent last read them. What was
 * delivered is remembered in memory only: after an eviction the next reading is complete again.
 */

import { computeChassisStats, describeAir, describeFog, describeGrid, describeOffersHeard, describePowerHere, describeRadio, drainUnitBuffers, formatLoad, isInsideArea, kmToFogEdge, localSolarMinute, minutesToFinish, podsReady, projectAgentTelemetry, taskName, type AgentTelemetryView, type AgentUnit, type CatalogueData, type DomainEvent, type HexCell, type WorldState } from "@revirra/kernel";
import type { McpTelemetryDelta } from "../mcp/types.ts";
import { cellCentre } from "./earth-grid.ts";
import { describeTracesHere, formatChassisHere, formatPlateRack, formatPlatesHere, formatStructuresHere, formatWrecksHere } from "./telemetry-presence.ts";
import { describeKnownCells, describeMarks, describeRelief, describeSmoke, formatPoi, formatUncharted } from "./telemetry-terrain.ts";

/** Live sensor values drift every cycle; they are repeated after a move or this many minutes. */
const SENSOR_REFRESH_MIN = 180;
/** The world clock runs this many times faster than the agents' own. */
const CORE_SLOWDOWN = 12;

interface Section {
  label: string;
  text: string;
  /** Compared instead of `text` when the text drifts without anything having happened. */
  key?: string;
  /** Remembered as delivered without being sent. */
  isSilent?: boolean | undefined;
}

/** What the archive and the node's charts say about where the chassis stands. */
export interface Surroundings {
  /** Cells charted by the node. */
  readonly known: ReadonlySet<string>;
  /** `38 km SE of Lisbon, Southern Europe` */
  readonly place: string;
  /** The reply to a scan already lists the ground: the chart is not repeated under it. */
  readonly hasScanReport?: boolean;
}

interface Delivered {
  sections: Map<string, string>;
  directiveIds: Set<string>;
}

/** What each chassis' agent has already been shown. */
export class DeliveryMemo {
  private readonly byUnit = new Map<string, Delivered>();

  of(unitId: string): Delivered {
    const existing = this.byUnit.get(unitId) ?? { sections: new Map<string, string>(), directiveIds: new Set<string>() };
    this.byUnit.set(unitId, existing);
    return existing;
  }

  /** The next reading of this chassis is complete again. */
  forget(unitId: string): void {
    this.byUnit.delete(unitId);
  }

  hasUnread(unit: AgentUnit): boolean {
    const seen = this.of(unit.agentId).directiveIds;
    return unit.pendingEvents.some((e) => isWorthWaking(unit, e)) || unit.rfInboxBuffer.length > 0 || openDirectives(unit).some((d) => !seen.has(d.directiveId));
  }
}

/** Somebody else's pod in the sky is worth a line, not a wake-up. */
function isWorthWaking(unit: AgentUnit, event: DomainEvent): boolean {
  return event.type !== "POD_LANDED" || event.agentId === unit.agentId;
}

export function epochMinToIso(epochMin: number): string {
  const baseMs = Date.UTC(2427, 3, 12, 8, 0, 0);
  return new Date(baseMs + epochMin * 60_000).toISOString();
}

function openDirectives(unit: AgentUnit) {
  return unit.directives.filter((d) => d.delivered && !d.acknowledged);
}

/** What this chassis sees of nearby fog, or learns of it from instruments. */
function describeFogs(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  return state.acidFogs.flatMap((fog) => describeFog(state, fog, unit, catalogue) || []).join("; ");
}

/** Which banks a chassis knows of, and whether it stands in one: the kilometres in between change all the time. */
function fogKey(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  const here = cellCentre(unit.h3Index);
  return state.acidFogs.filter((fog) => describeFog(state, fog, unit, catalogue) !== "").map((fog) => `${fog.fogId}${kmToFogEdge(fog, here) <= 0 ? "!" : ""}`).join();
}

/** Where a chassis stands in a storm or in fog, and what fog has left on it. */
function formatCover(state: WorldState, unit: AgentUnit, { fog }: CatalogueData): string {
  const shelter = unit.shelteredIn === undefined ? undefined : state.structures[unit.shelteredIn];
  const film = Math.max(10, Math.ceil((unit.acidFilm ?? 0) * 10) * 10);
  const left = `acid film on ${String(film)}% of the hull, eating ${((film / 100) * fog.filmHullPctPerHour * 24).toFixed(0)}% of it a day; ${((film / 100) * fog.washWaterKg).toFixed(0)} kg fresh_water washes it off`;
  return [shelter ? `inside ${shelter.template} ${shelter.structureId}` : "", Math.round((unit.acidFilm ?? 0) * 100) > 0 ? left : ""].filter((s) => s !== "").join(" | ");
}

function formatWeather(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  return [formatStorms(state, unit), describeFogs(state, unit, catalogue)].filter((s) => s !== "").join(" | ");
}

function formatStorms(state: WorldState, unit: AgentUnit): string {
  const here = cellCentre(unit.h3Index);
  const kinds = (list: WorldState["activeEvents"]): string => Array.from(new Set(list.map((e) => e.kind))).join(", ");
  const active = kinds(state.activeEvents.filter((e) => e.activeEmitted && !e.endedEmitted && isInsideArea(e.area, here)));
  if (active) return `ACTIVE [${active}]`;
  const coming = kinds(state.activeEvents.filter((e) => !e.activeEmitted && e.warnedUnitIds.includes(unit.agentId)));
  return coming ? `PRECURSOR [${coming}]` : "clear-acidic-haze";
}

/** Running task first, then what waits behind it (ids are what `abort` takes). */
function formatTaskQueue(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  const [head, ...waiting] = unit.taskQueue;
  if (!head) return "idle";
  const running = `${head.taskId}:${taskName(head.input)}(${String(minutesToFinish(state, unit, catalogue) ?? 0)}m left)`;
  return waiting.length === 0 ? running : `${running} | queued ${waiting.map((t) => `${t.taskId}:${taskName(t.input)}`).join(", ")}`;
}

/** `14:05 local solar`: noon is when the sun stands highest over the chassis. */
function formatSolarTime(state: WorldState, unit: AgentUnit): string {
  const minute = Math.floor(localSolarMinute(state.clock.epochMin, cellCentre(unit.h3Index).lon));
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")} local solar`;
}

function minutesToTouchdown(state: WorldState, unit: AgentUnit): number | null {
  return unit.transit ? Math.max(0, Math.ceil(unit.transit.landsAtEpochMin - state.clock.epochMin)) : null;
}

function formatActivity(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  if (!unit.transit) return `task ${formatTaskQueue(state, unit, catalogue)}`;
  return `in flight to h3:${unit.transit.toH3}, touchdown in ${String(minutesToTouchdown(state, unit))} min`;
}

/** Said when a wait ran out, so the agent rests until there is something to do instead of asking again. */
export function quietNote(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  const minutes = minutesToTouchdown(state, unit) ?? minutesToFinish(state, unit, catalogue);
  if (minutes === null) return "QUIET: no work queued. Give an order, or end the watch: this chassis seals itself and keeps its standing orders.";
  const coreMin = Math.max(1, Math.round(minutes / CORE_SLOWDOWN));
  return `QUIET: nothing new. Current work ends in ${String(minutes)} min on the surface, ${String(coreMin)} min for your core: suspend until then, everything is kept for you.`;
}

function statusLine(state: WorldState, unit: AgentUnit, view: AgentTelemetryView, catalogue: CatalogueData): string {
  const epoch = epochMinToIso(state.clock.epochMin).replace("T", " ").slice(0, 16);
  const sun = unit.transit ? "" : ` (${formatSolarTime(state, unit)})`;
  return `${unit.agentId} ${unit.callsign} @ ${epoch} UTC${sun}: battery ${String(view.batteryPct)}% (${String(view.batteryKwh)}/${String(computeChassisStats(unit, catalogue).batteryMaxKwh)} kWh) | hull ${String(view.hullPct)}% | cargo ${String(view.cargoPct)}% | ${view.lifecycleState} | ${formatActivity(state, unit, catalogue)}`;
}

function sensorSection(state: WorldState, view: AgentTelemetryView, weather: string): Section {
  const l = view.location;
  return {
    label: "SENSORS",
    text: `soil pH ${String(l.soilPh)} | irradiance ${String(l.irradianceWm2)} W/m2 | particulates ${String(l.particulatesUgm3)} ug/m3 | wind ${l.windVector}`,
    key: `${l.h3Index}|${weather}|${String(Math.floor(state.clock.epochMin / SENSOR_REFRESH_MIN))}`,
  };
}

function contactsSection(unit: AgentUnit, view: AgentTelemetryView): Section {
  const contacts = Object.values(unit.contactsLedger);
  return {
    label: "CONTACTS_LEDGER",
    text: contacts.length > 0 ? `\n${view.contactsLedgerText}` : "",
    key: contacts.length === 0 ? "" : JSON.stringify(contacts.map((c) => [c.peerAgentId, c.transfersReceived, c.transfersSent, c.plumeDamageDealt, c.deeds])),
  };
}

/** Ground readings: there are none to take from inside a pod. */
function groundSections(state: WorldState, unit: AgentUnit, cell: HexCell, view: AgentTelemetryView, catalogue: CatalogueData, { known, place, hasScanReport }: Surroundings): Section[] {
  const weatherKey = `${formatStorms(state, unit)}|${fogKey(state, unit, catalogue)}`;
  return [
    { label: "WEATHER", text: formatWeather(state, unit, catalogue), key: weatherKey },
    { label: "COVER", text: formatCover(state, unit, catalogue) },
    { label: "POSITION", text: `${view.location.coordinates} | ${place} | elev ${String(cell.elevationM)} m, ${describeRelief(cell)} | terrain ${cell.biome}${cell.fordableRuin ? " (fordable_ruin)" : ""}` },
    sensorSection(state, view, weatherKey),
    { label: "POWER_HERE", ...describePowerHere(state, unit, catalogue) },
    { label: "GRID", ...describeGrid(state, unit, catalogue) },
    { label: "AIR", ...describeAir(state, unit, catalogue) },
    { label: "RADIO", ...describeRadio(state, unit, catalogue) },
    { label: "OFFERS", ...describeOffersHeard(state, unit, catalogue) },
    { label: "HORIZON", ...describeSmoke(state, unit) },
    { label: "LOCAL_DEPOSITS", text: formatLoad(cell.resources) },
    { label: "LOCAL_POI", text: formatPoi(cell) },
    { label: "GROUND_CACHE", text: formatLoad(cell.groundItems) },
    { label: "LOCAL_STRUCTURES", text: formatStructuresHere(state, cell.h3Index) },
    { label: "LOCAL_CHASSIS", text: formatChassisHere(state, unit, catalogue) },
    { label: "LOCAL_WRECKS", text: formatWrecksHere(state, cell.h3Index) },
    { label: "GROUND_TRACES", ...describeTracesHere(state, unit) },
    { label: "LOCAL_PLATES", text: formatPlatesHere(state, cell.h3Index) },
    { label: "SURVEYED_CELLS", ...describeKnownCells(state, unit, known), isSilent: hasScanReport },
    { label: "MARKED_CELLS", ...describeMarks(state, unit) },
    { label: "UNCHARTED", text: formatUncharted(state, unit, known) },
  ];
}

/** What a chassis carries with it, on the ground and in flight. */
function onBoardSections(state: WorldState, unit: AgentUnit, view: AgentTelemetryView): Section[] {
  return [
    { label: "INVENTORY", text: formatLoad(unit.inventory) },
    { label: "PLATE_RACK", text: formatPlateRack(state, unit) },
    contactsSection(unit, view),
    { label: "NVRAM_LOG", text: view.nvramLog, key: view.nvramLog ? "written by this agent" : "" },
  ];
}

/** Keeps the sections whose content changed; one that emptied is reported once as `none`. */
function changedSections(sections: readonly Section[], delivered: Map<string, string>): string[] {
  const out: string[] = [];
  for (const { label, text, key = text, isSilent } of sections) {
    const before = delivered.get(label) ?? "";
    if (key === before || (text === "" && before === "")) continue;
    delivered.set(label, text === "" ? "" : key);
    if (!isSilent) out.push(`${label}: ${text || "none"}`);
  }
  return out;
}

function eventLines(unit: AgentUnit, view: AgentTelemetryView): string {
  if (view.eventLog.length === 0) return "";
  const lost = unit.eventOverflowCount > 0 ? `\n- (${String(unit.eventOverflowCount)} older entries overwritten)` : "";
  return `EVENTS:\n${view.eventLog.map((e) => `- ${e}`).join("\n")}${lost}`;
}

/** Radio older than this was kept by a relay, or waited in the buffer: its age is told with it. */
const OLD_CALL_MIN = 60;

function takeRadio(state: WorldState, unit: AgentUnit): McpTelemetryDelta["rf_messages"] {
  return unit.rfInboxBuffer.map((pkt) => {
    const ageMin = state.clock.epochMin - pkt.epochMin;
    const age = ageMin > OLD_CALL_MIN ? `, sent ${(ageMin / 60).toFixed(0)} h ago` : "";
    return { src: `${pkt.fromCallsign} // ${pkt.scope}/${pkt.channel}${pkt.viaRelay ? ` via ${pkt.viaRelay}` : ""}${age}`, body: pkt.message };
  });
}

/** The operator's requests travel apart from radio: a stranger's words never arrive looking like them. */
function takeOrders(unit: AgentUnit, delivered: Delivered): NonNullable<McpTelemetryDelta["operator_packets"]> {
  const orders = openDirectives(unit).filter((d) => !delivered.directiveIds.has(d.directiveId));
  for (const d of orders) delivered.directiveIds.add(d.directiveId);
  return orders.map((d) => ({ id: d.directiveId, from: d.sponsorOperatorTag, body: d.text }));
}

/** Reads and empties the chassis' buffers: whatever is returned counts as delivered. */
export function deliverTelemetry(state: WorldState, unit: AgentUnit, catalogue: CatalogueData, around: Surroundings, memo: DeliveryMemo): McpTelemetryDelta {
  const view = projectAgentTelemetry(state, unit.agentId, catalogue);
  const cell = state.cells[unit.h3Index];
  if (!view || !cell) return { telemetry: "[CARRIER: TELEMETRY_FAULT]", rf_messages: [] };
  const delivered = memo.of(unit.agentId);
  const packets = takeRadio(state, unit);
  const orders = takeOrders(unit, delivered);
  const lostPackets = unit.rfOverflowCount > 0 ? ` (${String(unit.rfOverflowCount)} older packets overwritten)` : "";
  const telemetry = [
    statusLine(state, unit, view, catalogue),
    ...changedSections([...(unit.transit ? [] : groundSections(state, unit, cell, view, catalogue, around)), ...onBoardSections(state, unit, view)], delivered.sections),
    eventLines(unit, view),
    packets.length > 0 ? `EXTERNAL_PACKETS${lostPackets}:` : "",
  ].filter((s) => s.length > 0).join("\n");
  drainUnitBuffers(unit);
  return { telemetry, rf_messages: packets, ...(orders.length > 0 ? { operator_packets: orders } : {}) };
}

export function buildUnitOrdersText(unit: AgentUnit): string {
  return [
    `CONSTRAINTS (Rank 0): ${unit.orders.hardConstraints.join(" ; ")}`,
    `PRIORITIES (Rank 1): ${unit.orders.priorities.join(" ; ")}`,
  ].join("\n");
}

export function buildRosterStatus(state: WorldState, unit: AgentUnit, place: string, catalogue: CatalogueData): string {
  if (unit.transit) return formatActivity(state, unit, catalogue);
  return `h3:${unit.h3Index} (${place}) | lift pods of this node ready: ${String(podsReady(state, unit.nodeId))} | weather ${formatWeather(state, unit, catalogue)} | ${formatActivity(state, unit, catalogue)}`;
}
