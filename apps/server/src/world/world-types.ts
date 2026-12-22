/** Types shared by `WorldDO`, the kernel adapter and the MCP/web surfaces. */

import type { MaterialRecord } from "@revirra/kernel";

export type WorldMode = "UNINITIALIZED" | "ACTIVE_PACING" | "IDLE_SLEEP";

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
