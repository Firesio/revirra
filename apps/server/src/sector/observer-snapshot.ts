/** Localhost `/api/dev/sector/inspect` view of the whole sector. */

import type { WorldState } from "@revirra/kernel";
import type { ObserverLog } from "./observer-log.ts";
import { epochMinToIso } from "./telemetry.ts";

export function buildObserverSnapshot(state: WorldState, log: ObserverLog) {
  return {
    sector_id: state.sectorId,
    clock: state.clock,
    epoch_iso: epochMinToIso(state.clock.epochMin),
    revived_hex_count: Object.values(state.cells).filter((c) => c.isGreenHex).length,
    cell_count: Object.keys(state.cells).length,
    weather_events: state.activeEvents,
    units: Object.values(state.agents).map((a) => ({
      unit_id: a.agentId, callsign: a.callsign, loadout: a.loadout, lifecycle: a.lifecycleState, h3_index: a.h3Index,
      battery_kwh: Number(a.chassis.batteryKwh.toFixed(2)),
      battery_pct: Number(((a.chassis.batteryKwh / a.chassis.batteryMaxKwh) * 100).toFixed(1)),
      hull_pct: Number(a.chassis.hullPct.toFixed(1)),
      inventory: a.inventory,
      active_task: a.taskQueue[0]?.input.tool ?? null,
      task_queue_len: a.taskQueue.length,
      standing_orders_len: a.standingOrders.length,
      directives: a.directives,
      rf_inbox_len: a.rfInboxBuffer.length,
    })),
    structures: Object.values(state.structures).map((s) => ({
      structure_id: s.structureId, template: s.template, owner: s.ownerAgentId, h3_index: s.h3Index, status: s.status, integrity_pct: Number(s.integrityPct.toFixed(1)),
    })),
    plates: Object.values(state.plates),
    plate_tally: state.plateTally,
    recent_highlights: state.recentHighlights.slice(-20),
    observer_log: log,
  };
}
