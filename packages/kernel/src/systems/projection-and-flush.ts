import {
  applyEventsToContactsLedger,
  projectSpectatorDiff,
  scoreHighlightEvents,
} from "../projectors/index";
import type {
  DomainEvent,
  KernelPorts,
  SpectatorDiff,
  WorldState,
} from "../types/index";

const MAX_RECENT_HIGHLIGHTS = 50;

export function runProjectionAndFlushSystem(
  state: WorldState,
  events: readonly DomainEvent[],
  ports?: KernelPorts,
): SpectatorDiff {
  applyEventsToContactsLedger(state, events);
  routeEventsToAgentBuffers(state, events);
  const highlights = scoreHighlightEvents(events);
  if (highlights.length > 0) {
    state.recentHighlights.push(...highlights);
    if (state.recentHighlights.length > MAX_RECENT_HIGHLIGHTS) {
      state.recentHighlights = state.recentHighlights.slice(-MAX_RECENT_HIGHLIGHTS);
    }
    ports?.broadcast?.publishHighlights(highlights);
  }
  const diff = projectSpectatorDiff(state, events, highlights);
  ports?.broadcast?.broadcastSpectatorDiff(diff);
  ports?.stateStore?.flushDirty(state);
  return diff;
}

function routeEventsToAgentBuffers(
  state: WorldState,
  events: readonly DomainEvent[],
): void {
  for (const evt of events) {
    if (evt.agentId) {
      const unit = state.agents[evt.agentId];
      if (unit) {
        unit.pendingEvents.push(evt);
      }
    }
    if (evt.targetAgentId && evt.targetAgentId !== evt.agentId) {
      const target = state.agents[evt.targetAgentId];
      if (target) {
        target.pendingEvents.push(evt);
      }
    }
  }
}
