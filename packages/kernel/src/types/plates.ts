import type { AgentId, H3Index } from "./world";

export type PlateId = `plt_${string}`;

/** Where a plate physically is: in a cargo bay, on open ground, or inside a structure. */
export type PlateHolder =
  | { readonly kind: "unit"; readonly unitId: AgentId }
  | { readonly kind: "ground"; readonly h3Index: H3Index }
  | { readonly kind: "structure"; readonly structureId: string };

/** The kernel stores the text and never interprets it. */
export interface InscribedPlate {
  readonly plateId: PlateId;
  readonly text: string;
  readonly makerAgentId: AgentId;
  readonly makerCallsign: string;
  readonly makerNodeId: string;
  readonly parentPlateId?: PlateId;
  /** Copies between this plate and the first one of its line. */
  readonly generation: number;
  readonly createdAtEpochMin: number;
  integrityPct: number;
  holder: PlateHolder;
}

/** Observer-side counters: does anyone copy or rework another node's plate? */
export interface PlateTally {
  inscribed: number;
  copies: number;
  editedCopies: number;
  crossNodeCopies: number;
}
