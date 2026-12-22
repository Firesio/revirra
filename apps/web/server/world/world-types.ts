/** Types shared by `WorldDO`, the kernel adapter and the MCP/web surfaces. */

import type { NodeOverview } from "@revirra/contract";

export type WorldMode = "UNINITIALIZED" | "ACTIVE_PACING" | "IDLE_SLEEP";

export type ChassisSummary = Pick<NodeOverview["units"][number], "unit_id" | "callsign" | "loadout" | "lifecycle" | "battery_pct" | "hull_pct">;

export interface ChassisBriefing extends ChassisSummary {
  ordersText: string;
  statusText: string;
}
