/** Pure mapping helpers converting `@revirra/kernel` models to `SectorDO` storage records. */

import {
  createAgentUnit,
  sanitizeNodeId,
  type AgentUnit,
  type CatalogueData,
  type HexCell,
  type LoadoutId,
  type MaterialRecord,
} from "@revirra/kernel";
import { DEFAULT_HOUSE_MODEL } from "../runner/ai-gateway.ts";
import type { SectorCellRecord, SectorUnitRecord } from "./kernel-port.ts";

export interface RealKernelUnitConfig {
  unitId: string;
  callsign: string;
  loadout: LoadoutId;
  hostingMode: "house" | "link" | "mcp";
  h3Index: string;
  sponsorTag: string;
  nodeId?: string;
  orders?: { hardConstraints: string[]; priorities: string[] };
  inventory?: MaterialRecord;
  batteryKwh?: number;
}

export function toSectorCell(cell: HexCell): SectorCellRecord {
  return {
    h3_index: cell.h3Index,
    terrain: cell.biome,
    soil_ph: Number((3.0 + cell.revivalMetrics.soilHealth * 3.8).toFixed(2)),
    revived: cell.isGreenHex,
    payload_json: JSON.stringify({
      lat: cell.lat,
      lon: cell.lon,
      elevation_m: cell.elevationM,
      is_water: cell.isWater,
      fordable_ruin: cell.fordableRuin,
      poi: cell.poi?.type ?? null,
    }),
  };
}

export function toSectorUnit(agent: AgentUnit): SectorUnitRecord {
  const hostingMode = agent.controlMode === "link_cli" ? "link" : agent.controlMode;
  return {
    unit_id: agent.agentId,
    callsign: agent.callsign,
    lifecycle: agent.lifecycleState,
    hosting_mode: hostingMode,
    h3_index: agent.h3Index,
    battery_pct: Number(((agent.chassis.batteryKwh / agent.chassis.batteryMaxKwh) * 100).toFixed(1)),
    hull_pct: Number(agent.chassis.hullPct.toFixed(1)),
    daily_turns_used: agent.uplinkQuota.turnsUsedToday,
    daily_tokens_used: agent.uplinkQuota.tokensUsedToday,
    daily_token_hold: agent.uplinkQuota.reservedTokens,
    wake_nonce: agent.wakeLock.nonce,
    wake_lock_until_ms: agent.wakeLock.inFlightUntilMs,
    has_active_tasks: agent.taskQueue.length > 0,
    payload_json: JSON.stringify({ loadout: agent.loadout, nvram_len: agent.nvramLog.length }),
  };
}

export function createInitialAgent(u: RealKernelUnitConfig, idx: number, catalogue: CatalogueData): AgentUnit {
  const resolvedNode = u.nodeId ?? (sanitizeNodeId(u.sponsorTag) || undefined);
  const agent = createAgentUnit({
    agentId: u.unitId,
    ...(resolvedNode ? { nodeId: resolvedNode } : {}),
    serialNumber: `SN-MK1-${String(idx + 1).padStart(4, "0")}`,
    callsign: u.callsign,
    sponsorOperatorTag: u.sponsorTag,
    controlMode: u.hostingMode === "link" ? "link_cli" : u.hostingMode,
    modelId: u.hostingMode === "house" ? `house:${DEFAULT_HOUSE_MODEL}` : u.hostingMode === "link" ? "link:external" : "mcp:external",
    loadout: u.loadout,
    h3Index: u.h3Index,
    orders: u.orders ?? {
      hardConstraints: ["Preserve chassis; maintain battery margin in storms."],
      priorities: ["Survey sector corridor and coordinate clean recovery."],
    },
    catalogue,
  });
  if (u.inventory) {
    agent.inventory = { ...u.inventory };
  }
  if (typeof u.batteryKwh === "number") {
    agent.chassis.batteryKwh = Math.max(0, Math.min(agent.chassis.batteryMaxKwh, u.batteryKwh));
  }
  if (u.hostingMode !== "mcp") {
    agent.pendingWakeTriggers.push("W1_BOOT_OR_TOUCHDOWN");
  }
  return agent;
}
