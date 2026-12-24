/** Whoever works on a place leaves a trace there, readable by all who come later. */

import type { AgentUnit, GroundTrace, H3Index, HexCell, StructureInstance, WorldState } from "../types/index";
import { collectHexRing } from "./hex-math";
import { markDirtyCell } from "./state-utils";

const MAX_TRACES = 12;
const MAST_SIGHT_RINGS = 4;

/** The same work by the same hands is one trace, as fresh as the last time. */
export function leaveTrace(state: WorldState, by: AgentUnit, act: string, h3Index: H3Index = by.h3Index): void {
  const cell = state.cells[h3Index];
  if (!cell) return;
  const trace: GroundTrace = { byAgentId: by.agentId, byCallsign: by.callsign, byNodeId: by.nodeId, act, epochMin: state.clock.epochMin };
  const others = (cell.traces ?? []).filter((t) => t.byAgentId !== by.agentId || t.act !== act);
  cell.traces = [...others, trace].slice(-MAX_TRACES);
  markDirtyCell(state, h3Index);
}

export function describeTrace(state: WorldState, trace: GroundTrace): string {
  const hours = Math.max(0, Math.round((state.clock.epochMin - trace.epochMin) / 60));
  return `${trace.byCallsign} (NODE:${trace.byNodeId}) ${trace.act}, ${hours < 48 ? `${String(hours)}h` : `${String(Math.round(hours / 24))} days`} ago`;
}

/** Who set goods like these down here last, or nothing when nobody is known to have. */
export function lastToSetDown(cell: HexCell, goods: readonly string[]): GroundTrace | undefined {
  return (cell.traces ?? []).findLast((t) => t.act.startsWith("set down ") && goods.some((g) => t.act.includes(g)));
}

/** Traces of work on one structure. */
export function tracesOn(state: WorldState, s: StructureInstance): GroundTrace[] {
  return (state.cells[s.h3Index]?.traces ?? []).filter((t) => t.act.includes(s.structureId));
}

/** Who did it is known at once only through a chassis nearby or a sensor mast in range; otherwise the ground has to tell. */
function isSeenByOwner(state: WorldState, s: StructureInstance): boolean {
  const near = new Set(collectHexRing(state, s.h3Index, 1));
  const inMastRange = new Set(collectHexRing(state, s.h3Index, MAST_SIGHT_RINGS));
  return (
    Object.values(state.agents).some((u) => u.nodeId === s.ownerNodeId && u.lifecycleState !== "DESTROYED" && !u.transit && near.has(u.h3Index)) ||
    Object.values(state.structures).some((o) => o.ownerNodeId === s.ownerNodeId && o.status === "OPERATIONAL" && o.template === "sensor_mast" && inMastRange.has(o.h3Index))
  );
}

/** Addresses an event to the node whose structure it was, when that node could see it. */
export function toOwner(state: WorldState, by: AgentUnit, s: StructureInstance): { targetNodeId?: string } {
  return by.nodeId !== s.ownerNodeId && isSeenByOwner(state, s) ? { targetNodeId: s.ownerNodeId } : {};
}
