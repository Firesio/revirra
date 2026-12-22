import { findOffer, resolveEscrowDepot, validateEscrowCargo } from "../guards/escrow-guard";
import { formatAmount, leftBehindNote, loadOrSetDown, rackRoom } from "../helpers/cargo-rack";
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
  CatalogueData,
  DomainEvent,
  EscrowOffer,
  MaterialId,
  MaterialRecord,
  StructureInstance,
  WorldState,
} from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

/** Executes `escrow_offer` / `escrow_accept` / `escrow_cancel` against a MK-II+ storage depot. */
export function completeEscrow(state: WorldState, agent: AgentUnit, input: CargoInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const fault = validateEscrowCargo(state, agent, input);
  const depot = resolveEscrowDepot(state, agent, input.targetId);
  if (fault !== null || !("structureId" in depot)) {
    return undone(fault?.message ?? "the depot is gone");
  }
  if (input.op === "escrow_offer") {
    return createOffer(state, agent, depot, input, events);
  }
  const offer = findOffer(depot, input.offerId);
  if (!offer) {
    return undone("that offer is no longer open");
  }
  depot.escrowOffers = (depot.escrowOffers ?? []).filter((o) => o.offerId !== offer.offerId);
  markDirtyStructure(state, depot.structureId);
  return input.op === "escrow_accept"
    ? settleOffer(state, agent, depot, offer, catalogue, events)
    : refundOffer(state, agent, depot, offer, catalogue, events);
}

function createOffer(
  state: WorldState,
  agent: AgentUnit,
  depot: StructureInstance,
  input: CargoInput,
  events: DomainEvent[],
): TaskReport {
  if (input.item === "all" || !input.requestItem) {
    return undone("an offer names one material on each side");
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
  return done(`offer ${offer.offerId} stands in ${depot.structureId}: ${formatAmount(offer.offerItem, offerQty)} for ${formatAmount(offer.requestItem, offer.requestQty)}`);
}

/** The seller is paid in person when standing here with room for it, otherwise into the depot. */
function sellerRecord(
  state: WorldState,
  depot: StructureInstance,
  offer: EscrowOffer,
  goods: { readonly item: MaterialId; readonly qty: number },
  catalogue: CatalogueData,
): MaterialRecord {
  const seller = state.agents[offer.sellerAgentId];
  if (seller && seller.h3Index === depot.h3Index && seller.lifecycleState !== "DESTROYED" && rackRoom(seller, catalogue, goods.item) >= goods.qty) {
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
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  const paid = removeMaterial(buyer.inventory, offer.requestItem, offer.requestQty);
  addMaterial(sellerRecord(state, depot, offer, { item: offer.requestItem, qty: paid }, catalogue), offer.requestItem, paid);
  const left = loadOrSetDown(state, buyer, catalogue, { [offer.offerItem]: offer.offerQty });
  markDirtyAgent(state, buyer.agentId);
  emitEvent(state, events, {
    type: "ESCROW_SETTLED",
    agentId: buyer.agentId,
    targetAgentId: offer.sellerAgentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `Escrow ${offer.offerId} on ${depot.structureId} settled: ${buyer.callsign} (NODE:${buyer.nodeId}) took ${offer.offerQty} ${offer.offerItem} for ${paid} ${offer.requestItem}`,
    data: { offerId: offer.offerId, soldItem: offer.offerItem, soldQty: offer.offerQty, paidItem: offer.requestItem, paidQty: paid },
  });
  return done(`offer ${offer.offerId} settled: got ${formatAmount(offer.offerItem, offer.offerQty)} for ${formatAmount(offer.requestItem, paid)}${leftBehindNote(left)}`);
}

function refundOffer(
  state: WorldState,
  actor: AgentUnit,
  depot: StructureInstance,
  offer: EscrowOffer,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  addMaterial(sellerRecord(state, depot, offer, { item: offer.offerItem, qty: offer.offerQty }, catalogue), offer.offerItem, offer.offerQty);
  emitEvent(state, events, {
    type: "ESCROW_CANCELLED",
    agentId: actor.agentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `${actor.callsign} withdrew escrow ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} returned`,
    data: { offerId: offer.offerId },
  });
  return done(`offer ${offer.offerId} withdrawn, ${formatAmount(offer.offerItem, offer.offerQty)} returned`);
}
