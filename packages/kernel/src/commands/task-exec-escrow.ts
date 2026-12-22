import { findOffer, resolveEscrowDepot, validateEscrowCargo } from "../guards/escrow-guard";
import {
  addMaterial,
  allocateId,
  emitEvent,
  markDirtyAgent,
  markDirtyStructure,
  removeMaterial,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CargoInput,
  DomainEvent,
  EscrowOffer,
  MaterialRecord,
  StructureInstance,
  WorldState,
} from "../types/index";

/** Executes `escrow_offer` / `escrow_accept` / `escrow_cancel` against a MK-II+ storage depot. */
export function completeEscrow(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput,
  events: DomainEvent[],
): void {
  if (validateEscrowCargo(state, agent, input) !== null) {
    return;
  }
  const depot = resolveEscrowDepot(state, agent, input.targetId);
  if (!("structureId" in depot)) {
    return;
  }
  if (input.op === "escrow_offer") {
    createOffer(state, agent, depot, input, events);
    return;
  }
  const offer = findOffer(depot, input.offerId);
  if (!offer) {
    return;
  }
  depot.escrowOffers = (depot.escrowOffers ?? []).filter((o) => o.offerId !== offer.offerId);
  markDirtyStructure(state, depot.structureId);
  if (input.op === "escrow_accept") {
    settleOffer(state, agent, depot, offer, events);
  } else {
    refundOffer(state, agent, depot, offer, events);
  }
}

function createOffer(
  state: WorldState,
  agent: AgentUnit,
  depot: StructureInstance,
  input: CargoInput,
  events: DomainEvent[],
): void {
  if (input.item === "all" || !input.requestItem) {
    return;
  }
  const offerQty = removeMaterial(agent.inventory, input.item, input.qty ?? 0);
  const offer: EscrowOffer = {
    offerId: allocateId(state, "esc"),
    structureId: depot.structureId,
    sellerAgentId: agent.agentId,
    sellerNodeId: agent.nodeId,
    offerItem: input.item,
    offerQty,
    requestItem: input.requestItem,
    requestQty: input.requestQty ?? 0,
    createdAtEpochMin: state.clock.epochMin,
    ...(input.targetNodeId ? { targetNodeId: input.targetNodeId } : {}),
  };
  depot.escrowOffers = [...(depot.escrowOffers ?? []), offer];
  markDirtyStructure(state, depot.structureId);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "ESCROW_OFFERED",
    agentId: agent.agentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `${agent.callsign} locked ${offer.offerQty} ${offer.offerItem} in ${depot.structureId} for ${offer.requestQty} ${offer.requestItem} (offer ${offer.offerId})`,
    data: { offerId: offer.offerId, offerItem: offer.offerItem, offerQty: offer.offerQty },
  });
}

function sellerRecord(
  state: WorldState,
  depot: StructureInstance,
  offer: EscrowOffer,
): MaterialRecord {
  const seller = state.agents[offer.sellerAgentId];
  if (seller && seller.h3Index === depot.h3Index && seller.lifecycleState !== "DESTROYED") {
    markDirtyAgent(state, seller.agentId);
    return seller.inventory;
  }
  return depot.storageInventory;
}

function settleOffer(
  state: WorldState,
  buyer: AgentUnit,
  depot: StructureInstance,
  offer: EscrowOffer,
  events: DomainEvent[],
): void {
  const paid = removeMaterial(buyer.inventory, offer.requestItem, offer.requestQty);
  addMaterial(sellerRecord(state, depot, offer), offer.requestItem, paid);
  addMaterial(buyer.inventory, offer.offerItem, offer.offerQty);
  markDirtyAgent(state, buyer.agentId);
  emitEvent(state, events, {
    type: "CARGO_TRANSFERRED",
    agentId: buyer.agentId,
    targetAgentId: offer.sellerAgentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `${buyer.callsign} settled escrow ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} released for ${paid} ${offer.requestItem}`,
    data: { offerId: offer.offerId, item: offer.offerItem, qty: offer.offerQty },
  });
  emitEvent(state, events, {
    type: "ESCROW_SETTLED",
    agentId: buyer.agentId,
    targetAgentId: offer.sellerAgentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `Escrow ${offer.offerId} on ${depot.structureId} settled between NODE:${offer.sellerNodeId} and NODE:${buyer.nodeId}`,
    data: { offerId: offer.offerId },
  });
}

function refundOffer(
  state: WorldState,
  actor: AgentUnit,
  depot: StructureInstance,
  offer: EscrowOffer,
  events: DomainEvent[],
): void {
  addMaterial(sellerRecord(state, depot, offer), offer.offerItem, offer.offerQty);
  emitEvent(state, events, {
    type: "ESCROW_CANCELLED",
    agentId: actor.agentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `${actor.callsign} withdrew escrow ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} returned`,
    data: { offerId: offer.offerId },
  });
}
