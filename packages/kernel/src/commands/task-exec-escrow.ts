import { findOffer, isEscrowOp, resolveEscrowDepot, validateEscrowCargo } from "../guards/escrow-guard";
import { formatAmount, leftBehindNote, loadOrSetDown, rackRoom } from "../helpers/cargo-rack";
import {
  addMaterial,
  allocateId,
  emitEvent,
  markDirtyAgent,
  markDirtyStructure,
  removeMaterial,
} from "../helpers/state-utils";
import { lockerAntenna } from "../helpers/offers";
import { leaveTrace } from "../helpers/traces";
import type {
  AgentUnit,
  CargoInput,
  CatalogueData,
  DomainEvent,
  EscrowOffer,
  StructureInstance,
  WorldState,
} from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

/** Executes `escrow_offer` / `escrow_accept` / `escrow_cancel` against a storage depot. */
export function completeEscrow(state: WorldState, agent: AgentUnit, input: CargoInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const fault = validateEscrowCargo(state, agent, input);
  const depot = isEscrowOp(input.op) ? resolveEscrowDepot(state, agent, input.targetId, input.op) : null;
  if (fault !== null || depot === null || !("structureId" in depot)) {
    return undone(fault?.message ?? "the depot is gone");
  }
  if (input.op === "escrow_offer") {
    return createOffer(state, agent, depot, input, catalogue, events);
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
  catalogue: CatalogueData,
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
  return done(`offer ${offer.offerId} stands in ${depot.structureId}: ${formatAmount(offer.offerItem, offerQty)} for ${formatAmount(offer.requestItem, offer.requestQty)}. The locker calls it out ${callsOutFor(state, depot, catalogue)}`);
}

/** Who can hear of it at all. */
function callsOutFor(state: WorldState, depot: StructureInstance, catalogue: CatalogueData): string {
  const km = (lockerAntenna(state, depot, catalogue)?.levelKm ?? 0).toFixed(0);
  return `for ${km} km over flat ground${depot.locked ? ", to its own node and its allow_nodes" : ""}`;
}

/**
 * The seller is paid in person when standing here with room for it. Otherwise the payment stays in
 * the escrow locker under an id of its own, where only the seller's node can collect it.
 */
function paySeller(state: WorldState, depot: StructureInstance, offer: EscrowOffer, paid: number, catalogue: CatalogueData): string {
  const seller = state.agents[offer.sellerAgentId];
  if (seller && seller.h3Index === depot.h3Index && seller.lifecycleState !== "DESTROYED" && rackRoom(seller, catalogue, offer.requestItem) >= paid) {
    addMaterial(seller.inventory, offer.requestItem, paid);
    markDirtyAgent(state, seller.agentId);
    return "";
  }
  const held: EscrowOffer = {
    offerId: allocateId(state, "esc"),
    structureId: depot.structureId,
    sellerAgentId: offer.sellerAgentId,
    sellerNodeId: offer.sellerNodeId,
    offerItem: offer.requestItem,
    offerQty: paid,
    requestItem: offer.requestItem,
    requestQty: 0,
    createdAtEpochMin: state.clock.epochMin,
    isPayment: true,
  };
  depot.escrowOffers = [...(depot.escrowOffers ?? []), held];
  return `; the payment waits in ${depot.structureId} as ${held.offerId}, its seller collects it with escrow_cancel`;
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
  const heldNote = paySeller(state, depot, offer, paid, catalogue);
  const left = loadOrSetDown(state, buyer, catalogue, { [offer.offerItem]: offer.offerQty });
  markDirtyAgent(state, buyer.agentId);
  leaveTrace(state, buyer, `traded ${offer.requestItem} for ${offer.offerItem} at ${depot.structureId}`);
  emitEvent(state, events, {
    type: "ESCROW_SETTLED",
    agentId: buyer.agentId,
    targetAgentId: offer.sellerAgentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `Escrow ${offer.offerId} on ${depot.structureId} settled: ${buyer.callsign} (NODE:${buyer.nodeId}) took ${offer.offerQty} ${offer.offerItem} for ${paid} ${offer.requestItem}${heldNote}`,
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
  const left = loadOrSetDown(state, actor, catalogue, { [offer.offerItem]: offer.offerQty });
  emitEvent(state, events, {
    type: "ESCROW_CANCELLED",
    agentId: actor.agentId,
    structureId: depot.structureId,
    h3Index: depot.h3Index,
    summary: `${actor.callsign} withdrew escrow ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} returned`,
    data: { offerId: offer.offerId },
  });
  return done(`offer ${offer.offerId} withdrawn, ${formatAmount(offer.offerItem, offer.offerQty)} returned${leftBehindNote(left)}`);
}
