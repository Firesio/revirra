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

const MAX_CONTACTS = 40;
const MAX_CONTACTS_SHOWN = 8;
const MAX_DEEDS = 6;
const MAX_DEEDS_SHOWN = 3;

/** Work done to somebody else's things or chassis, in words that take no side. */
const DEED_WORDS: Readonly<Record<string, string>> = {
  STRUCTURE_REPAIRED: "repaired",
  STRUCTURE_UPGRADED: "refitted",
  STRUCTURE_SABOTAGED: "damaged",
  STRUCTURE_DISMANTLED: "took apart",
  UNIT_STRIPPED: "emptied the rack of this chassis",
  UNIT_TOWED: "towed this chassis",
};

export function applyEventsToContactsLedger(
  state: WorldState,
  events: readonly DomainEvent[],
): void {
  for (const evt of events) {
    if (evt.type === "CARGO_TRANSFERRED") {
      recordTransfer(state, evt.agentId, evt.targetAgentId, evt.data?.item, evt.data?.qty);
    } else if (evt.type === "ESCROW_SETTLED") {
      recordTransfer(state, evt.targetAgentId, evt.agentId, evt.data?.soldItem, evt.data?.soldQty);
      recordTransfer(state, evt.agentId, evt.targetAgentId, evt.data?.paidItem, evt.data?.paidQty);
    } else if (evt.type === "PLUME_DRIFTED") {
      recordPlumeDamage(state, evt);
    } else if (evt.type === "VAULT_STRIPPED") {
      recordWitnessedVaultStrip(state, evt);
    } else {
      recordDeed(state, evt);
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
  };
  observer.contactsLedger[peerId] = created;
  forgetOldestContact(observer);
  return created;
}

function forgetOldestContact(observer: AgentUnit): void {
  const known = Object.values(observer.contactsLedger);
  if (known.length <= MAX_CONTACTS) {
    return;
  }
  const oldest = known.reduce((a, b) => (b.lastSeenEpochMin < a.lastSeenEpochMin ? b : a));
  delete observer.contactsLedger[oldest.peerAgentId];
}

function recordTransfer(
  state: WorldState,
  senderId: AgentId | undefined,
  receiverId: AgentId | undefined,
  rawItem: unknown,
  rawQty: unknown,
): void {
  const sender = senderId ? state.agents[senderId] : undefined;
  const receiver = receiverId ? state.agents[receiverId] : undefined;
  const item = findMaterialId(rawItem);
  const qty = typeof rawQty === "number" ? rawQty : 0;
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

function noteDeed(rec: ContactRecord, deed: string): void {
  rec.deeds = [...(rec.deeds ?? []).filter((d) => d !== deed), deed].slice(-MAX_DEEDS);
}

/** Kept by the chassis it was done to, or by every chassis of the node whose structure it was. */
function recordDeed(state: WorldState, evt: DomainEvent): void {
  const deed = typeof evt.data?.deed === "string" ? evt.data.deed : DEED_WORDS[evt.type];
  if (!deed || !evt.agentId) {
    return;
  }
  const what = evt.data?.deed === undefined && evt.structureId ? `${deed} ${evt.structureId}` : deed;
  for (const unit of Object.values(state.agents)) {
    const isTold = unit.agentId === evt.targetAgentId || (unit.nodeId === evt.targetNodeId && unit.lifecycleState !== "DESTROYED");
    const rec = isTold ? getOrCreateContact(state, unit, evt.agentId) : null;
    if (rec) {
      noteDeed(rec, `${what} @ h3:${evt.h3Index ?? "unknown"}`);
      markDirtyAgent(state, unit.agentId);
    }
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
      noteDeed(rec, `stripped the bio_vault @ h3:${evt.h3Index}`);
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

/** Most recent contacts first: what changed hands, and what was done to this unit. */
export function formatContactsLedger(state: WorldState, agent: AgentUnit): string {
  return Object.values(agent.contactsLedger)
    .sort((a, b) => b.lastSeenEpochMin - a.lastSeenEpochMin)
    .slice(0, MAX_CONTACTS_SHOWN)
    .map((rec) => formatContact(state, rec))
    .join("\n");
}

function formatContact(state: WorldState, rec: ContactRecord): string {
  const hoursAgo = Math.max(0, Math.round((state.clock.epochMin - rec.lastSeenEpochMin) / 60));
  const notes = [
    describeTransfers("received", rec.transfersReceived),
    describeTransfers("sent", rec.transfersSent),
    rec.plumeDamageDealt > 0 ? `their plume degraded local air (-${Math.round(rec.plumeDamageDealt * 420)} ug/m3 shift)` : "",
    (rec.deeds ?? []).slice(-MAX_DEEDS_SHOWN).join("; "),
  ].filter((n) => n.length > 0);
  return `- ${rec.peerCallsign} last ${hoursAgo}h ago @ ${formatWgs84(rec.lastSeenLat, rec.lastSeenLon)} (h3:${rec.lastSeenH3})${notes.map((n) => ` · ${n}`).join("")}`;
}

function describeTransfers(verb: string, record: ContactRecord["transfersReceived"]): string {
  const items = Object.entries(record).map(([item, qty]) => `${Math.round(qty ?? 0)} ${item}`);
  return items.length > 0 ? `${verb} ${items.join(", ")}` : "";
}
