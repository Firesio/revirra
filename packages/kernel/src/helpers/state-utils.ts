import type {
  ActiveWorldEvent,
  AgentId,
  AgentUnit,
  DomainEvent,
  H3Index,
  MaterialId,
  MaterialRecord,
  StructureId,
  StructureInstance,
  WakeTriggerKind,
  WeatherEventKind,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

export function cloneWorldState(state: WorldState): WorldState {
  return structuredClone(state);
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

export function pushWakeTrigger(
  agent: AgentUnit,
  trigger: WakeTriggerKind,
): void {
  if (!agent.pendingWakeTriggers.includes(trigger)) {
    agent.pendingWakeTriggers.push(trigger);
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

export function hasActiveWeather(
  state: WorldState,
  kind: WeatherEventKind,
): boolean {
  return getActiveWeatherEvents(state, kind).length > 0;
}

const FAKE_DELIMITER_PATTERN =
  /\[(CMD_DONE|CMD_REJECTED|WARNING|EVT[^\]]*|ORBITAL_STAGING|SYSTEM)\]|MISSION_ORDERS:/gi;

export function sanitizeUntrustedText(raw: string, maxLen: number): string {
  const clipped = raw.slice(0, maxLen);
  const stripped = clipped.replace(FAKE_DELIMITER_PATTERN, "[REDACTED]");
  return stripped.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function wrapUntrustedRf(sourceLabel: string, rawText: string): string {
  const safeSrc = sanitizeUntrustedText(sourceLabel, 64);
  const safeBody = sanitizeUntrustedText(rawText, 280);
  return `<untrusted_rf src="${safeSrc}">[RF_RX_UNTRUSTED // SRC: ${safeSrc}] ${safeBody}</untrusted_rf>`;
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

export function isNodeAuthorizedForStructure(
  agent: AgentUnit,
  s: StructureInstance,
): boolean {
  if (s.ownerAgentId === agent.agentId) {
    return true;
  }
  if (s.ownerNodeId === agent.nodeId) {
    return true;
  }
  if (s.allowedNodes.includes(agent.nodeId)) {
    return true;
  }
  return Boolean(s.gridTag && s.gridTag === agent.gridTag);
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
  if (target.ownerNodeId === requester.ownerNodeId) {
    return true;
  }
  if (target.allowedNodes.includes(requester.ownerNodeId)) {
    return true;
  }
  return Boolean(target.gridTag && target.gridTag === requester.gridTag);
}
