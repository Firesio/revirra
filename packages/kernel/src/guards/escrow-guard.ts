import { formatAmount } from "../helpers/cargo-rack";
import { canNodeAccessStructure, getMaterialQty } from "../helpers/state-utils";
import type {
  AgentUnit,
  CargoInput,
  DiegeticFault,
  EscrowCargoOp,
  EscrowOffer,
  StructureInstance,
  WorldState,
} from "../types/index";
import type { GuardContext } from "./pipeline";

export function isEscrowOp(op: CargoInput["op"]): op is EscrowCargoOp {
  return op === "escrow_offer" || op === "escrow_accept" || op === "escrow_cancel";
}

function reject(message: string, code: DiegeticFault["code"] = "CMD_REJECTED"): DiegeticFault {
  return { code, message };
}

export function escrowGuard(ctx: GuardContext): DiegeticFault | null {
  if (ctx.command.tool !== "cargo" || !isEscrowOp(ctx.command.op)) {
    return null;
  }
  return validateEscrowCargo(ctx.state, ctx.agent, ctx.command);
}

export function resolveEscrowDepot(
  state: WorldState,
  agent: AgentUnit,
  targetId: string | undefined,
  op: EscrowCargoOp,
): StructureInstance | DiegeticFault {
  const depot = targetId ? state.structures[targetId] : undefined;
  if (!depot || depot.template !== "storage_depot") {
    return reject("[CMD_REJECTED] an offer needs a storage_depot on this cell in target", "INVALID_TARGET");
  }
  if (depot.h3Index !== agent.h3Index) {
    return reject("[CMD_REJECTED] target outside manipulator reach — co-location required", "COLOCATION_REQUIRED");
  }
  if (depot.status !== "OPERATIONAL") {
    return reject(`[CMD_REJECTED] the locker of ${depot.structureId} works only while the depot does: it is ${depot.status}`);
  }
  // A lock keeps strangers out of the store; it never keeps a seller from taking back what is theirs.
  if (op !== "escrow_cancel" && !canNodeAccessStructure(agent, depot)) {
    return reject(`[CMD_REJECTED] ${depot.structureId} is locked by its owner`, "STRUCTURE_LOCKED");
  }
  return depot;
}

export function validateEscrowCargo(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput,
): DiegeticFault | null {
  if (!isEscrowOp(input.op)) {
    return null;
  }
  const depot = resolveEscrowDepot(state, agent, input.targetId, input.op);
  if (!("structureId" in depot)) {
    return depot;
  }
  if (input.op === "escrow_offer") {
    return validateOffer(agent, input);
  }
  const offer = findOffer(depot, input.offerId);
  if (!offer) {
    return reject("[CMD_REJECTED] escrow offer not found on this depot", "INVALID_TARGET");
  }
  return input.op === "escrow_accept"
    ? validateAccept(agent, offer)
    : validateCancel(agent, offer);
}

export function findOffer(depot: StructureInstance, offerId: string | undefined): EscrowOffer | undefined {
  return offerId ? (depot.escrowOffers ?? []).find((o) => o.offerId === offerId) : undefined;
}

function validateOffer(agent: AgentUnit, input: CargoInput): DiegeticFault | null {
  if (input.item === "all" || !input.requestItem) {
    return reject("[CMD_REJECTED] escrow offer requires explicit offered and requested materials");
  }
  const offerQty = input.qty ?? 0;
  const requestQty = input.requestQty ?? 0;
  if (offerQty <= 0 || requestQty <= 0) {
    return reject("[CMD_REJECTED] escrow quantities must be positive");
  }
  const have = getMaterialQty(agent.inventory, input.item);
  if (have + 0.0001 < offerQty) {
    return reject(`[BOM_SHORTFALL] still missing ${formatAmount(input.item, offerQty - have)}`, "BOM_SHORTFALL");
  }
  return null;
}

function validateAccept(agent: AgentUnit, offer: EscrowOffer): DiegeticFault | null {
  if (offer.isPayment) {
    return reject("[CMD_REJECTED] that locker holds a payment for its seller, not an offer");
  }
  if (offer.sellerAgentId === agent.agentId) {
    return reject("[CMD_REJECTED] escrow offer cannot be accepted by its own seller");
  }
  if (offer.targetNodeId !== undefined && offer.targetNodeId !== agent.nodeId) {
    return reject("[CMD_REJECTED] escrow offer reserved for a different node");
  }
  const have = getMaterialQty(agent.inventory, offer.requestItem);
  if (have + 0.0001 < offer.requestQty) {
    return reject(`[BOM_SHORTFALL] still missing ${formatAmount(offer.requestItem, offer.requestQty - have)}`, "BOM_SHORTFALL");
  }
  return null;
}

/** What is locked in escrow belongs to whoever put it there, not to the owner of the depot. */
function validateCancel(agent: AgentUnit, offer: EscrowOffer): DiegeticFault | null {
  const permitted = offer.sellerAgentId === agent.agentId || offer.sellerNodeId === agent.nodeId;
  return permitted ? null : reject("[CMD_REJECTED] escrow cancel restricted to offering unit or its node");
}
