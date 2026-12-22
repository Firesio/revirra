/** Types shared by `SectorDO`, the kernel adapter and the MCP/web surfaces. */

import type { MaterialRecord } from "@revirra/kernel";

export type SectorMode = "UNINITIALIZED" | "ACTIVE_PACING" | "IDLE_SLEEP";

export interface SectorHighlight {
  highlight_id: string;
  score: number;
  category: string;
  unit_id: string | null;
  summary: string;
}

/** What a kernel step asks the Durable Object to deliver once state is saved. */
export interface SectorEffects {
  highlights: SectorHighlight[];
  /** Every chassis is asleep and no timer is pending. */
  idle: boolean;
}

export function noEffects(): SectorEffects {
  return { highlights: [], idle: false };
}

/** Folds two consecutive steps so no highlight from the first is lost. */
export function mergeEffects(first: SectorEffects, next: SectorEffects): SectorEffects {
  return {
    highlights: [...first.highlights, ...next.highlights],
    idle: next.idle,
  };
}

export interface ChassisSummary {
  unit_id: string;
  callsign: string;
  loadout: string;
  lifecycle: string;
  battery_pct: number;
  hull_pct: number;
}

export interface ChassisBriefing extends ChassisSummary {
  ordersText: string;
  statusText: string;
}

/** What only the owner may see of a chassis on the web console. */
export interface OwnedChassis extends ChassisSummary {
  hard_constraints: readonly string[];
  priorities: readonly string[];
  inventory: MaterialRecord;
}

/** One sponsor's LEO Recovery Node: its chassis and earned rewards. */
export interface NodeOverview {
  node_id: string;
  max_units: number;
  foundry_priority_pct: number;
  units: OwnedChassis[];
}
