/** What stands on the ground because somebody built it. */

import type { MaterialId, MaterialRecord } from "./materials";
import type { H3Index, AgentId, StructureId } from "./world";

export type StructureStatus = "IN_PROGRESS" | "OPERATIONAL" | "FAULTED";

export type StructureTier = 1 | 2 | 3;

export interface EscrowOffer {
  readonly offerId: string;
  readonly structureId: StructureId;
  readonly sellerAgentId: AgentId;
  readonly sellerNodeId: string;
  readonly offerItem: MaterialId;
  readonly offerQty: number;
  readonly requestItem: MaterialId;
  readonly requestQty: number;
  readonly createdAtEpochMin: number;
  readonly targetNodeId?: string;
  /** A payment kept for the seller of a settled offer: nobody can accept it, only the seller's node collects it. */
  readonly isPayment?: true;
}

/** A public call as a radio relay keeps it. */
export interface KeptCall {
  readonly fromAgentId: AgentId;
  readonly fromCallsign: string;
  readonly message: string;
  readonly epochMin: number;
  readonly sharedH3?: readonly H3Index[];
  /** The call of a flat chassis: only its last one counts. */
  readonly isDistress?: true;
  /** The sender and everybody who received it since. */
  readonly heardBy: AgentId[];
}

export interface StructureInstance {
  readonly structureId: StructureId;
  readonly template: string;
  readonly ownerAgentId: AgentId;
  ownerNodeId: string;
  tier: StructureTier;
  allowedNodes: string[];
  gridTag?: string;
  readonly h3Index: H3Index;
  integrityPct: number;
  status: StructureStatus;
  readonly buildStagesTotal: number;
  buildStagesDone: number;
  buildProgressMin: number;
  readonly buildTotalMin: number;
  materialCostPaid: MaterialRecord;
  locked: boolean;
  storedKwh: number;
  storageInventory: MaterialRecord;
  /** Fuel feed of a burner in percent; full when absent. */
  throttlePct?: number;
  /** What a producer delivered in the last step. */
  outputKw?: number;
  /** Whether a relay had the power to send in the last step. */
  isOnAir?: boolean;
  /** Public calls a relay sent on in the last day, oldest first. */
  keptCalls?: KeptCall[];
  /** How much of its full field a filter tower holds up, 0..1, and the charge left in its capacitors. */
  fieldStrength?: number;
  reserveKwh?: number;
  /** Nodes whose fields outweigh the one of this tower beside it, as its own node was told. */
  outweighedBy?: string[];
  activeBurnFuel: MaterialId | "biomass" | null;
  offshootProgressHours: number;
  /** What an automatic digger was told to dig; without it, whatever the ground holds most of. */
  digs?: MaterialId;
  /** Hours a workshop has put into the piece on its bench. */
  benchHours?: number;
  escrowOffers?: EscrowOffer[];
}
