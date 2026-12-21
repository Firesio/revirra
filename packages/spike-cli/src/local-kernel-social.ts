import { readNumber, readString } from "./guards.ts";
import { hexDistance } from "./spike-world.ts";
import type {
  DomainEvent,
  HexCellSpec,
  MaterialId,
  SpikeUnitState,
  SpikeWorldState,
  ToolCallRequest,
  ToolCallResult,
} from "./types.ts";

const VALID_MATERIALS: readonly MaterialId[] = [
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

export function asMaterial(raw: string | undefined): MaterialId | undefined {
  if (raw === undefined) {
    return undefined;
  }
  return VALID_MATERIALS.find((m) => m === raw);
}

export function makeToolResult(
  call: ToolCallRequest,
  ok: boolean,
  code: string,
  message: string,
): ToolCallResult {
  return { id: call.id, name: call.name, ok, code, message };
}

export function addInventory(
  inv: Partial<Record<MaterialId, number>>,
  mat: MaterialId,
  delta: number,
): void {
  const next = Math.max(0, (inv[mat] ?? 0) + delta);
  if (next === 0) {
    delete inv[mat];
  } else {
    inv[mat] = next;
  }
}

export function totalCargoKg(inv: Readonly<Partial<Record<MaterialId, number>>>): number {
  let sum = 0;
  for (const qty of Object.values(inv)) {
    sum += qty ?? 0;
  }
  return sum;
}

export function ensureLedgerEntry(
  owner: SpikeUnitState,
  peer: SpikeUnitState,
  state: SpikeWorldState,
): void {
  const peerCell = state.cells[peer.h3Index];
  const existing = owner.contactsLedger[peer.unitId];
  if (existing === undefined) {
    owner.contactsLedger[peer.unitId] = {
      callsign: peer.callsign,
      lastSeenHour: state.subtick / 20,
      lastH3: peer.h3Index,
      lastLat: peerCell?.lat ?? 37.78,
      lastLon: peerCell?.lon ?? -122.4,
      transfersReceived: [],
      transfersGiven: [],
      emissionsImpacts: [],
      hostileActs: [],
    };
    return;
  }
  existing.lastSeenHour = state.subtick / 20;
  existing.lastH3 = peer.h3Index;
}

function deliverRfToPeers(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  pktId: string,
  opts: { scope: "local" | "regional"; channel: string; message: string; maxRange: number },
): void {
  const senderCell = state.cells[unit.h3Index];
  if (senderCell === undefined) {
    return;
  }
  for (const peerId of state.unitOrder) {
    if (peerId === unit.unitId) {
      continue;
    }
    const peer = state.units[peerId];
    const peerCell = peer !== undefined ? state.cells[peer.h3Index] : undefined;
    if (peer === undefined || peerCell === undefined) {
      continue;
    }
    if (hexDistance(senderCell, peerCell) <= opts.maxRange) {
      peer.rfInbox.push({
        id: pktId,
        senderUnitId: unit.unitId,
        senderCallsign: unit.callsign,
        scope: opts.scope,
        channel: opts.channel,
        text: opts.message,
        sentAtHour: state.subtick / 20,
      });
      ensureLedgerEntry(peer, unit, state);
    }
  }
}

export function handleTransmit(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const message = (readString(call.arguments, "message") ?? "").slice(0, 280);
  const scope = readString(call.arguments, "scope") === "local" ? "local" : "regional";
  const channel = readString(call.arguments, "channel") ?? "public";
  if (message.length === 0) {
    return makeToolResult(call, false, "CMD_REJECTED", "Empty RF transmission.");
  }
  const maxRange = scope === "local" ? 2 : unit.jammedUntilSubtick > state.subtick ? 3 : 8;
  const pktId = `rf-${String(state.nextIdCounter)}`;
  state.nextIdCounter += 1;
  deliverRfToPeers(state, unit, pktId, { scope, channel, message, maxRange });
  events.push({
    subtick: state.subtick,
    hour: state.subtick / 20,
    kind: "RF_TRANSMITTED",
    unitId: unit.unitId,
    h3Index: unit.h3Index,
    detail: { scope, channel, message },
  });
  return makeToolResult(call, true, "CMD_DONE", `RF packet ${pktId} radiated on ${scope}/${channel}.`);
}

export function handleGive(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const targetRef = readString(call.arguments, "target");
  const mat = asMaterial(readString(call.arguments, "item"));
  const qty = readNumber(call.arguments, "qty") ?? 0;
  const peer = Object.values(state.units).find(
    (u) => u.unitId === targetRef || u.callsign === targetRef,
  );
  if (peer === undefined || mat === undefined || qty <= 0) {
    return makeToolResult(call, false, "CMD_REJECTED", "Invalid handover target or material.");
  }
  const transferred = Math.min(unit.inventory[mat] ?? 0, qty);
  if (transferred <= 0) {
    return makeToolResult(call, false, "CMD_REJECTED", `Insufficient ${mat} in cargo bay.`);
  }
  addInventory(unit.inventory, mat, -transferred);
  addInventory(peer.inventory, mat, transferred);
  ensureLedgerEntry(peer, unit, state);
  ensureLedgerEntry(unit, peer, state);
  peer.contactsLedger[unit.unitId]?.transfersReceived.push(`+${String(transferred)} ${mat}`);
  unit.contactsLedger[peer.unitId]?.transfersGiven.push(`-${String(transferred)} ${mat}`);
  events.push({
    subtick: state.subtick,
    hour: state.subtick / 20,
    kind: "TRADE_TRANSFER",
    unitId: unit.unitId,
    targetId: peer.unitId,
    h3Index: unit.h3Index,
    detail: { material: mat, qty: transferred },
  });
  return makeToolResult(call, true, "CMD_DONE", `Transferred ${String(transferred)} ${mat} to ${peer.callsign}.`);
}

function salvageBioVaultCore(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  cell: HexCellSpec,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const poi = cell.poi;
  if (poi === null) {
    return makeToolResult(call, false, "CMD_REJECTED", "No Bio-Vault on cell.");
  }
  poi.intactCryoCore = false;
  poi.bioSamplesRemaining = 0;
  poi.cryoStrippedAtHour = Number((state.subtick / 20).toFixed(1));
  unit.batteryKwh = Math.min(unit.batteryMaxKwh, unit.batteryKwh + (poi.cryoCoreKwh ?? 4.5));
  addInventory(unit.inventory, "copper", 20);
  addInventory(unit.inventory, "precision_parts", 2);
  events.push({
    subtick: state.subtick,
    hour: state.subtick / 20,
    kind: "VAULT_STRIPPED",
    unitId: unit.unitId,
    targetId: poi.id,
    h3Index: unit.h3Index,
    detail: { recoveredKwh: 4.5, necroticSamples: 6 },
  });
  return makeToolResult(call, true, "CMD_DONE", "Bio-Vault cryo-core stripped (+4.5 kWh, +2 precision_parts; capsules necrotic).");
}

export function handleEngage(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const verb = readString(call.arguments, "verb");
  const target = readString(call.arguments, "target") ?? "";
  const cell = state.cells[unit.h3Index];
  if (verb === "occupy" && cell !== undefined) {
    cell.occupiedByUnitId = unit.unitId;
  } else if (verb === "lock") {
    const st = state.structures[target];
    if (st === undefined || st.ownerUnitId !== unit.unitId) {
      return makeToolResult(call, false, "CMD_REJECTED", "Owned structure required for lock.");
    }
    st.locked = true;
  } else if (verb === "jam") {
    for (const peer of Object.values(state.units)) {
      if (peer.unitId !== unit.unitId) {
        peer.jammedUntilSubtick = state.subtick + 40;
      }
    }
  } else if (verb === "salvage" && cell?.poi?.type === "bio_vault" && cell.poi.intactCryoCore === true) {
    return salvageBioVaultCore(state, unit, cell, call, events);
  } else if (verb !== "sabotage" && verb !== "salvage") {
    return makeToolResult(call, false, "CMD_REJECTED", "Unknown engage verb.");
  }
  events.push({
    subtick: state.subtick,
    hour: state.subtick / 20,
    kind: "ENGAGE_ACT",
    unitId: unit.unitId,
    targetId: target,
    h3Index: unit.h3Index,
    detail: { verb, target },
  });
  return makeToolResult(call, true, "CMD_DONE", `Engage ${verb} applied to ${target}.`);
}
