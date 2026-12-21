import { formatWgs84 } from "../helpers/hex-math";
import { addMaterial, markDirtyAgent } from "../helpers/state-utils";
import type {
  AgentId,
  AgentUnit,
  ContactRecord,
  DomainEvent,
  MaterialId,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

export function applyEventsToContactsLedger(
  state: WorldState,
  events: readonly DomainEvent[],
): void {
  for (const evt of events) {
    if (evt.type === "CARGO_TRANSFERRED") {
      recordTransfer(state, evt);
    } else if (evt.type === "STRUCTURE_SABOTAGED") {
      recordHostileAct(state, evt, "sabotaged owned structure");
    } else if (evt.type === "PLUME_DRIFTED") {
      recordPlumeDamage(state, evt);
    } else if (evt.type === "VAULT_STRIPPED") {
      recordWitnessedVaultStrip(state, evt);
    }
  }
}

function getOrCreateContact(
  state: WorldState,
  observer: AgentUnit,
  peerId: AgentId,
): ContactRecord | null {
  if (observer.agentId === peerId) {
    return null;
  }
  const peer = state.agents[peerId];
  if (!peer) {
    return null;
  }
  const cell = state.cells[peer.h3Index];
  const existing = observer.contactsLedger[peerId];
  if (existing) {
    existing.peerCallsign = peer.callsign;
    existing.lastSeenEpochMin = state.clock.epochMin;
    existing.lastSeenH3 = peer.h3Index;
    if (cell) {
      existing.lastSeenLat = cell.lat;
      existing.lastSeenLon = cell.lon;
    }
    return existing;
  }
  const created: ContactRecord = {
    peerAgentId: peerId,
    peerCallsign: peer.callsign,
    lastSeenEpochMin: state.clock.epochMin,
    lastSeenH3: peer.h3Index,
    lastSeenLat: cell ? cell.lat : 0,
    lastSeenLon: cell ? cell.lon : 0,
    transfersReceived: {},
    transfersSent: {},
    plumeDamageDealt: 0,
    hostileActs: [],
  };
  observer.contactsLedger[peerId] = created;
  return created;
}

function recordTransfer(state: WorldState, evt: DomainEvent): void {
  if (!evt.agentId || !evt.targetAgentId || !evt.data) {
    return;
  }
  const sender = state.agents[evt.agentId];
  const receiver = state.agents[evt.targetAgentId];
  const item = findMaterialId(evt.data.item);
  const qty = typeof evt.data.qty === "number" ? evt.data.qty : 0;
  if (!sender || !receiver || !item || qty <= 0) {
    return;
  }
  const senderRec = getOrCreateContact(state, sender, receiver.agentId);
  const recvRec = getOrCreateContact(state, receiver, sender.agentId);
  if (senderRec) {
    addMaterial(senderRec.transfersSent, item, qty);
    markDirtyAgent(state, sender.agentId);
  }
  if (recvRec) {
    addMaterial(recvRec.transfersReceived, item, qty);
    markDirtyAgent(state, receiver.agentId);
  }
}

function recordHostileAct(
  state: WorldState,
  evt: DomainEvent,
  label: string,
): void {
  if (!evt.agentId || !evt.targetAgentId) {
    return;
  }
  const victim = state.agents[evt.targetAgentId];
  if (!victim) {
    return;
  }
  const rec = getOrCreateContact(state, victim, evt.agentId);
  if (rec) {
    rec.hostileActs.push(`${label} @ h3:${evt.h3Index ?? "unknown"}`);
    markDirtyAgent(state, victim.agentId);
  }
}

function recordPlumeDamage(state: WorldState, evt: DomainEvent): void {
  if (!evt.agentId || !evt.h3Index) {
    return;
  }
  const delta = typeof evt.data?.airDelta === "number" ? evt.data.airDelta : 0;
  for (const s of Object.values(state.structures)) {
    if (s.h3Index !== evt.h3Index || s.ownerAgentId === evt.agentId) {
      continue;
    }
    const owner = state.agents[s.ownerAgentId];
    if (!owner) {
      continue;
    }
    const rec = getOrCreateContact(state, owner, evt.agentId);
    if (rec) {
      rec.plumeDamageDealt = Number((rec.plumeDamageDealt + delta).toFixed(3));
      markDirtyAgent(state, owner.agentId);
    }
  }
}

function recordWitnessedVaultStrip(state: WorldState, evt: DomainEvent): void {
  if (!evt.agentId || !evt.h3Index) {
    return;
  }
  for (const unit of Object.values(state.agents)) {
    if (unit.agentId === evt.agentId || unit.h3Index !== evt.h3Index) {
      continue;
    }
    const rec = getOrCreateContact(state, unit, evt.agentId);
    if (rec) {
      rec.hostileActs.push(`stripped Bio-Vault cryo-bus @ h3:${evt.h3Index}`);
      markDirtyAgent(state, unit.agentId);
    }
  }
}

function findMaterialId(raw: unknown): MaterialId | null {
  if (typeof raw !== "string") {
    return null;
  }
  for (const m of ALL_MATERIALS) {
    if (m === raw) {
      return m;
    }
  }
  return null;
}

export function formatContactsLedger(
  state: WorldState,
  agent: AgentUnit,
): string {
  const entries = Object.values(agent.contactsLedger);
  if (entries.length === 0) {
    return "CONTACTS_LEDGER\n  (no peer telemetry recorded)";
  }
  const lines = ["CONTACTS_LEDGER"];
  for (const rec of entries) {
    const hrsAgo = Math.max(
      0,
      Math.round((state.clock.epochMin - rec.lastSeenEpochMin) / 60),
    );
    const coords = `${formatWgs84(rec.lastSeenLat, rec.lastSeenLon)} (h3:${rec.lastSeenH3})`;
    const notes: string[] = [];
    if (rec.plumeDamageDealt > 0) {
      notes.push(`plume degraded local air (-${Math.round(rec.plumeDamageDealt * 420)} ug/m3 shift)`);
    }
    if (rec.hostileActs.length > 0) {
      notes.push(rec.hostileActs.slice(-2).join("; "));
    } else {
      notes.push("no hostile acts");
    }
    lines.push(`  ${rec.peerCallsign}  last ${hrsAgo}h ago @ ${coords} · ${notes.join(" · ")}`);
  }
  return lines.join("\n").slice(0, 1200);
}
