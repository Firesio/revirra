/**
 * Agent-facing telemetry. The first reading of a chassis is complete; later ones carry the
 * status line plus only the sections that changed since the agent last read them. What was
 * delivered is remembered in memory only: after an eviction the next reading is complete again.
 */

import { drainUnitBuffers, projectAgentTelemetry, type AgentTelemetryView, type AgentUnit, type CatalogueData, type HexCell, type WorldState } from "@revirra/kernel";
import type { McpTelemetryDelta } from "../mcp/types.ts";
import { formatChassisHere, formatPlateRack, formatPlatesHere, formatStructuresHere, formatWrecksHere } from "./telemetry-presence.ts";
import { formatKnownCells, formatMaterials, formatPoi, formatUncharted } from "./telemetry-terrain.ts";

/** Live sensor values drift every cycle; they are repeated after a move or this many minutes. */
const SENSOR_REFRESH_MIN = 180;

interface Section {
  label: string;
  text: string;
  /** Compared instead of `text` when the text drifts without anything having happened. */
  key?: string;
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
    return unit.pendingEvents.length > 0 || unit.rfInboxBuffer.length > 0 || openDirectives(unit).some((d) => !seen.has(d.directiveId));
  }
}

export function epochMinToIso(epochMin: number): string {
  const baseMs = Date.UTC(2427, 3, 12, 8, 0, 0);
  return new Date(baseMs + epochMin * 60_000).toISOString();
}

function openDirectives(unit: AgentUnit) {
  return unit.directives.filter((d) => d.delivered && !d.acknowledged);
}

function formatWeather(state: WorldState, unit: AgentUnit): string {
  const kinds = (list: WorldState["activeEvents"]): string => Array.from(new Set(list.map((e) => e.kind))).join(", ");
  const active = kinds(state.activeEvents.filter((e) => e.activeEmitted && !e.endedEmitted));
  if (active) return `ACTIVE [${active}]`;
  const coming = kinds(state.activeEvents.filter((e) => !e.activeEmitted && e.warnedUnitIds.includes(unit.agentId)));
  return coming ? `PRECURSOR [${coming}]` : "clear-acidic-haze";
}

/** Running task first, then what waits behind it (ids are what `abort` takes). */
function formatTaskQueue(unit: AgentUnit): string {
  const [head, ...waiting] = unit.taskQueue;
  if (!head) return "idle";
  const running = `${head.taskId}:${head.input.tool}(${String(Math.ceil(head.remainingMin))}m left${head.input.tool === "navigate" ? " on this leg" : ""})`;
  return waiting.length === 0 ? running : `${running} | queued ${waiting.map((t) => `${t.taskId}:${t.input.tool}`).join(", ")}`;
}

function statusLine(state: WorldState, unit: AgentUnit, view: AgentTelemetryView): string {
  const epoch = epochMinToIso(state.clock.epochMin).replace("T", " ").slice(0, 16);
  return `${unit.agentId} ${unit.callsign} @ ${epoch} UTC: battery ${String(view.batteryPct)}% (${String(view.batteryKwh)}/${String(unit.chassis.batteryMaxKwh)} kWh) | hull ${String(view.hullPct)}% | cargo ${String(view.cargoPct)}% | ${view.lifecycleState} | task ${formatTaskQueue(unit)}`;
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
    key: contacts.length === 0 ? "" : JSON.stringify(contacts.map((c) => [c.peerAgentId, c.transfersReceived, c.transfersSent, c.plumeDamageDealt, c.hostileActs])),
  };
}

function buildSections(state: WorldState, unit: AgentUnit, cell: HexCell, view: AgentTelemetryView, known: ReadonlySet<string>): Section[] {
  const weather = formatWeather(state, unit);
  return [
    { label: "WEATHER", text: weather },
    { label: "POSITION", text: `${view.location.coordinates} | elev ${String(cell.elevationM)} m | terrain ${cell.biome}${cell.fordableRuin ? " (fordable_ruin)" : ""}` },
    sensorSection(state, view, weather),
    { label: "INVENTORY", text: formatMaterials(unit.inventory) },
    { label: "PLATE_RACK", text: formatPlateRack(state, unit) },
    { label: "LOCAL_DEPOSITS", text: formatMaterials(cell.resources) },
    { label: "LOCAL_POI", text: formatPoi(cell) },
    { label: "GROUND_CACHE", text: formatMaterials(cell.groundItems) },
    { label: "LOCAL_STRUCTURES", text: formatStructuresHere(state, cell.h3Index) },
    { label: "LOCAL_CHASSIS", text: formatChassisHere(state, unit) },
    { label: "LOCAL_WRECKS", text: formatWrecksHere(state, cell.h3Index) },
    { label: "LOCAL_PLATES", text: formatPlatesHere(state, cell.h3Index) },
    { label: "SURVEYED_CELLS", text: formatKnownCells(state, unit, known) },
    { label: "UNCHARTED", text: formatUncharted(state, unit, known) },
    contactsSection(unit, view),
    { label: "NVRAM_LOG", text: view.nvramLog, key: view.nvramLog ? "written by this agent" : "" },
  ];
}

/** Keeps the sections whose content changed; one that emptied is reported once as `none`. */
function changedSections(sections: readonly Section[], delivered: Map<string, string>): string[] {
  const out: string[] = [];
  for (const { label, text, key = text } of sections) {
    const before = delivered.get(label) ?? "";
    if (key === before || (text === "" && before === "")) continue;
    out.push(`${label}: ${text || "none"}`);
    delivered.set(label, text === "" ? "" : key);
  }
  return out;
}

function eventLines(unit: AgentUnit, view: AgentTelemetryView): string {
  if (view.eventLog.length === 0) return "";
  const lost = unit.eventOverflowCount > 0 ? `\n- (${String(unit.eventOverflowCount)} older entries overwritten)` : "";
  return `EVENTS:\n${view.eventLog.map((e) => `- ${e}`).join("\n")}${lost}`;
}

function takePackets(unit: AgentUnit, delivered: Delivered): McpTelemetryDelta["rf_messages"] {
  const radio = unit.rfInboxBuffer.map((pkt) => ({ src: `${pkt.fromCallsign} // ${pkt.scope}/${pkt.channel}`, body: pkt.message }));
  const orders = openDirectives(unit).filter((d) => !delivered.directiveIds.has(d.directiveId));
  for (const d of orders) delivered.directiveIds.add(d.directiveId);
  return [...radio, ...orders.map((d) => ({ src: `OPERATOR_PACKET ${d.directiveId} // ${d.sponsorOperatorTag}`, body: d.text }))];
}

/** Reads and empties the chassis' buffers: whatever is returned counts as delivered. */
export function deliverTelemetry(state: WorldState, unit: AgentUnit, catalogue: CatalogueData, known: ReadonlySet<string>, memo: DeliveryMemo): McpTelemetryDelta {
  const view = projectAgentTelemetry(state, unit.agentId, catalogue);
  const cell = state.cells[unit.h3Index];
  if (!view || !cell) return { telemetry: "[CARRIER: TELEMETRY_FAULT]", rf_messages: [] };
  const delivered = memo.of(unit.agentId);
  const packets = takePackets(unit, delivered);
  const lostPackets = unit.rfOverflowCount > 0 ? ` (${String(unit.rfOverflowCount)} older packets overwritten)` : "";
  const telemetry = [
    statusLine(state, unit, view),
    ...changedSections(buildSections(state, unit, cell, view, known), delivered.sections),
    eventLines(unit, view),
    packets.length > 0 ? `EXTERNAL_PACKETS${lostPackets}:` : "",
  ].filter((s) => s.length > 0).join("\n");
  drainUnitBuffers(unit);
  return { telemetry, rf_messages: packets };
}

export function buildUnitOrdersText(unit: AgentUnit): string {
  return [
    `CONSTRAINTS (Rank 0): ${unit.orders.hardConstraints.join(" ; ")}`,
    `PRIORITIES (Rank 1): ${unit.orders.priorities.join(" ; ")}`,
  ].join("\n");
}

export function buildRosterStatus(state: WorldState, unit: AgentUnit): string {
  return `h3:${unit.h3Index} | weather ${formatWeather(state, unit)} | task ${formatTaskQueue(unit)}`;
}
