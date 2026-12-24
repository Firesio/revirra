import { applyEventsToContactsLedger, scoreHighlightEvents } from "../projectors/index";
import { isInsideArea } from "../helpers/state-utils";
import { pushUnitEvent } from "../helpers/unit-buffers";
import type { AgentUnit, DomainEvent, WorldState } from "../types/index";

const MAX_RECENT_HIGHLIGHTS = 50;

export function runProjectionAndFlushSystem(state: WorldState, events: readonly DomainEvent[]): void {
  applyEventsToContactsLedger(state, events);
  for (const evt of events) {
    for (const unit of eventRecipients(state, evt)) {
      pushUnitEvent(unit, evt);
    }
  }
  const fresh = scoreHighlightEvents(events.filter((evt) => !isWithinOneNode(state, evt)));
  if (fresh.length === 0) return;
  const told = new Set(fresh.map((h) => h.summary));
  state.recentHighlights = [...state.recentHighlights.filter((h) => !told.has(h.summary)), ...fresh].slice(-MAX_RECENT_HIGHLIGHTS);
}

/** Goods moving between two chassis of one node are housekeeping, no turning point. */
function isWithinOneNode(state: WorldState, evt: DomainEvent): boolean {
  if (evt.type !== "CARGO_TRANSFERRED") return false;
  const from = state.agents[evt.agentId ?? ""];
  return from !== undefined && from.nodeId === state.agents[evt.targetAgentId ?? ""]?.nodeId;
}

function isWitness(state: WorldState, evt: DomainEvent, unit: AgentUnit): boolean {
  const here = state.cells[unit.h3Index];
  return evt.area !== undefined && here !== undefined && unit.lifecycleState !== "DESTROYED" && isInsideArea(evt.area, here);
}

function eventRecipients(state: WorldState, evt: DomainEvent): AgentUnit[] {
  return Object.values(state.agents).filter(
    (unit) =>
      unit.agentId === evt.agentId ||
      unit.agentId === evt.targetAgentId ||
      unit.nodeId === evt.targetNodeId ||
      isWitness(state, evt, unit),
  );
}
