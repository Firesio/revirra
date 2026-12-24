import { fogOver } from "./acid-fog";
import { haversineKm } from "./hex-math";
import type {
  ActiveWorldEvent,
  AgentId,
  AgentUnit,
  DomainEvent,
  GeoArea,
  H3Index,
  HexCell,
  MaterialId,
  MaterialRecord,
  StructureId,
  StructureInstance,
  WeatherEventKind,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

function cloneCell(cell: HexCell): HexCell {
  return {
    ...cell,
    poi: cell.poi ? { ...cell.poi } : null,
    resources: { ...cell.resources },
    ...(cell.dug ? { dug: { ...cell.dug } } : {}),
    groundItems: { ...cell.groundItems },
    revivalMetrics: { ...cell.revivalMetrics },
  };
}

/** Cells dominate the state, so they are copied by hand; `structuredClone` is many times slower. */
export function cloneWorldState(state: WorldState): WorldState {
  const { cells, ...rest } = state;
  const copied: Record<H3Index, HexCell> = {};
  for (const [h3, cell] of Object.entries(cells)) copied[h3] = cloneCell(cell);
  return { ...structuredClone(rest), cells: copied };
}

export function allocateId(state: WorldState, prefix: string): string {
  state.nextIdSeq += 1;
  return `${prefix}_${String(state.nextIdSeq).padStart(5, "0")}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function markDirtyCell(state: WorldState, h3Index: H3Index): void {
  if (!state.dirtyCells.includes(h3Index)) {
    state.dirtyCells.push(h3Index);
  }
}

export function markDirtyAgent(state: WorldState, agentId: AgentId): void {
  if (!state.dirtyAgents.includes(agentId)) {
    state.dirtyAgents.push(agentId);
  }
}

export function markDirtyStructure(
  state: WorldState,
  structureId: StructureId,
): void {
  if (!state.dirtyStructures.includes(structureId)) {
    state.dirtyStructures.push(structureId);
  }
}

export function getMaterialQty(record: MaterialRecord, id: MaterialId): number {
  return record[id] ?? 0;
}

export function addMaterial(
  record: MaterialRecord,
  id: MaterialId,
  qty: number,
): void {
  if (qty <= 0) {
    return;
  }
  record[id] = Number((getMaterialQty(record, id) + qty).toFixed(4));
}

export function removeMaterial(
  record: MaterialRecord,
  id: MaterialId,
  qty: number,
): number {
  const avail = getMaterialQty(record, id);
  const taken = Math.min(avail, Math.max(0, qty));
  const rem = Number((avail - taken).toFixed(4));
  if (rem <= 0) {
    delete record[id];
  } else {
    record[id] = rem;
  }
  return taken;
}

export function mergeMaterialRecords(
  target: MaterialRecord,
  source: MaterialRecord,
): void {
  for (const id of ALL_MATERIALS) {
    const qty = source[id];
    if (qty !== undefined && qty > 0) {
      addMaterial(target, id, qty);
    }
  }
}

export function emitEvent(
  state: WorldState,
  events: DomainEvent[],
  partial: Omit<DomainEvent, "eventId" | "epochMin">,
): DomainEvent {
  const evt: DomainEvent = {
    eventId: allocateId(state, "evt"),
    epochMin: state.clock.epochMin,
    ...partial,
  };
  events.push(evt);
  return evt;
}

export function getActiveWeatherEvents(
  state: WorldState,
  kind?: WeatherEventKind,
): ActiveWorldEvent[] {
  const now = state.clock.epochMin;
  return state.activeEvents.filter(
    (e) =>
      now >= e.startedAtEpochMin &&
      now < e.endsAtEpochMin &&
      (kind === undefined || e.kind === kind),
  );
}

export function isInsideArea(area: GeoArea, at: { readonly lat: number; readonly lon: number }): boolean {
  return haversineKm(area.lat, area.lon, at.lat, at.lon) <= area.radiusKm;
}

/** Whether that weather is overhead at this very place. */
export function hasActiveWeather(
  state: WorldState,
  kind: WeatherEventKind,
  at: Pick<HexCell, "lat" | "lon" | "reliefM"> | undefined,
): boolean {
  if (kind === "acid_fog") return fogOver(state, at) !== undefined;
  return at !== undefined && getActiveWeatherEvents(state, kind).some((front) => isInsideArea(front.area, at));
}

/** A piling crossing is under water for as long as the monsoon stands over it. */
export function isFordFlooded(state: WorldState, cell: HexCell): boolean {
  return cell.fordableRuin && hasActiveWeather(state, "acid_monsoon", cell);
}

export const MARK_LABEL = { 1: "MK-I", 2: "MK-II", 3: "MK-III" } as const;

const FAKE_DELIMITER_PATTERN =
  /\[(?:CMD_[A-Z]+|WARNING|EVT|EQA|SYSTEM|INSPECT)\b[^\]]*\]|MISSION_ORDERS:/gi;

export function sanitizeUntrustedText(raw: string, maxLen: number): string {
  const clipped = raw.slice(0, maxLen);
  const stripped = clipped.replace(FAKE_DELIMITER_PATTERN, "[REDACTED]");
  return stripped.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The one fence around any text another party wrote. */
export function wrapUntrustedRf(sourceLabel: string, rawText: string): string {
  const safeSrc = sanitizeUntrustedText(sourceLabel, 64);
  const safeBody = sanitizeUntrustedText(rawText, 600);
  return `<untrusted_rf src="${safeSrc}">${safeBody}</untrusted_rf>`;
}

/**
 * A request from the chassis' own operator. Its words are escaped like any outside text, and the
 * element is one no radio sender can produce, so nobody else can speak as the operator.
 */
export function wrapOperatorPacket(directiveId: string, operatorTag: string, rawText: string): string {
  const id = sanitizeUntrustedText(directiveId, 32);
  const from = sanitizeUntrustedText(operatorTag, 64);
  return `<operator_packet id="${id}" from="${from}">${sanitizeUntrustedText(rawText, 600)}</operator_packet>`;
}

export function maskSponsorOperatorTag(raw: string): string {
  const match = /Volunteer Operator #\d+[^<\n]*/.exec(raw);
  if (match) {
    return sanitizeUntrustedText(match[0], 64);
  }
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) % 900;
  }
  return `Volunteer Operator #${100 + Math.abs(hash)} // Ceres Relay`;
}

export function sanitizeNodeId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Rights come from the owner only. A `grid_tag` is a self-declared label and opens nothing. */
export function isNodeAuthorizedForStructure(
  agent: AgentUnit,
  s: StructureInstance,
): boolean {
  if (s.ownerAgentId === agent.agentId) {
    return true;
  }
  return s.ownerNodeId === agent.nodeId || s.allowedNodes.includes(agent.nodeId);
}

export function canNodeAccessStructure(
  agent: AgentUnit,
  s: StructureInstance,
): boolean {
  return !s.locked || isNodeAuthorizedForStructure(agent, s);
}

export const STRUCTURE_UPGRADE_BOMS: Readonly<Record<2 | 3, MaterialRecord>> = {
  2: { scrap_steel: 90, copper: 20, aggregate: 60 },
  3: { precision_parts: 2, scrap_steel: 140, copper: 35, aggregate: 100 },
};

export function canStructureShareWith(
  requester: StructureInstance,
  target: StructureInstance,
): boolean {
  if (!target.locked || target.ownerAgentId === requester.ownerAgentId) {
    return true;
  }
  return target.ownerNodeId === requester.ownerNodeId || target.allowedNodes.includes(requester.ownerNodeId);
}

/** Neither of the two has locked the other out. */
export const areOpenToEachOther = (a: StructureInstance, b: StructureInstance): boolean => canStructureShareWith(a, b) && canStructureShareWith(b, a);

export function hasLandingPad(state: WorldState, h3Index: H3Index): boolean {
  return Object.values(state.structures).some(
    (s) => s.h3Index === h3Index && s.template === "landing_pad" && s.status === "OPERATIONAL",
  );
}
