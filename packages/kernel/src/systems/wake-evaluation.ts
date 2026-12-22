import {
  emitEvent,
  markDirtyAgent,
  pushWakeTrigger,
} from "../helpers/state-utils";
import { projectAgentTelemetry } from "../projectors/index";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  KernelPorts,
  WakeDecision,
  WorldState,
} from "../types/index";

export const WAKE_LEASE_MS = 45_000;
export const WAKE_COALESCE_MS = 25_000;
export const IDLE_REWAKE_MS = 90_000;
export const RF_PUBLIC_THROTTLE_MS = 25 * 60 * 1000;
export const DEFAULT_RESERVED_TOKENS = 600;

export function runWakeEvaluationSystem(
  state: WorldState,
  nowMs: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
  ports?: KernelPorts,
): WakeDecision[] {
  const decisions: WakeDecision[] = [];
  for (const agent of Object.values(state.agents)) {
    expireStaleWakeLock(state, agent, nowMs);
    evaluateBufferedRfTriggers(agent, nowMs);
    evaluateIdleRewake(state, agent, nowMs);
    const decision = evaluateAgentWake(state, agent, nowMs, events);
    if (!decision) {
      continue;
    }
    decisions.push(decision);
    const telemetry = projectAgentTelemetry(state, agent.agentId, catalogue);
    if (telemetry) {
      ports?.wakeBus?.dispatchWake(decision, telemetry);
    }
  }
  return decisions;
}

function expireStaleWakeLock(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
): void {
  if (agent.wakeLock.nonce !== null && agent.wakeLock.inFlightUntilMs <= nowMs) {
    // Timed-out wake lease forfeits token reservation and unlocks agent.
    agent.uplinkQuota.reservedTurns = Math.max(0, agent.uplinkQuota.reservedTurns - 1);
    agent.uplinkQuota.reservedTokens = Math.max(
      0,
      agent.uplinkQuota.reservedTokens - agent.wakeLock.reservedTokens,
    );
    agent.uplinkQuota.tokensUsedToday += agent.wakeLock.reservedTokens;
    agent.wakeLock.nonce = null;
    agent.wakeLock.inFlightUntilMs = 0;
    agent.wakeLock.reservedTokens = 0;
    markDirtyAgent(state, agent.agentId);
  }
}

function evaluateBufferedRfTriggers(agent: AgentUnit, nowMs: number): void {
  for (const pkt of agent.rfInboxBuffer) {
    if (pkt.carrierOffline || pkt.piggybackOnly) {
      continue;
    }
    if (pkt.addressed) {
      pushWakeTrigger(agent, "W5_SOCIAL_OR_CONTACT");
      continue;
    }
    const lastMs = agent.rfSenderThrottleMs[pkt.fromAgentId] ?? -RF_PUBLIC_THROTTLE_MS;
    if (nowMs - lastMs >= RF_PUBLIC_THROTTLE_MS) {
      agent.rfSenderThrottleMs[pkt.fromAgentId] = nowMs;
      pushWakeTrigger(agent, "W5_SOCIAL_OR_CONTACT");
    }
  }
}

function evaluateIdleRewake(state: WorldState, agent: AgentUnit, nowMs: number): void {
  if (
    agent.controlMode === "mcp" ||
    agent.lifecycleState !== "ACTIVE" ||
    agent.taskQueue.length > 0 ||
    agent.standbyMode !== "none" ||
    agent.wakeLock.nonce !== null ||
    agent.pendingWakeTriggers.length > 0
  ) {
    return;
  }
  const idleRewakeMs = state.pacingOverrides?.idleRewakeMs ?? IDLE_REWAKE_MS;
  if (agent.lastWakeMs > 0 && nowMs - agent.lastWakeMs >= idleRewakeMs) {
    pushWakeTrigger(agent, "W2_QUEUE_EMPTY");
  }
}

function evaluateAgentWake(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  events: DomainEvent[],
): WakeDecision | null {
  if (agent.pendingWakeTriggers.length === 0) {
    return null;
  }
  // Gate 1: Lifecycle
  if (agent.lifecycleState !== "ACTIVE" && agent.lifecycleState !== "INTRODUCING") {
    return null;
  }
  // Gate 1b: Pull-based MCP clients never receive pushed wake leases; do not burn daily quota while idle.
  if (agent.controlMode === "mcp") {
    agent.pendingWakeTriggers = [];
    return null;
  }
  // Gate 2: Standing-order firmware pre-emption
  if (agent.standingOrderTriggeredThisTick && onlyPreemptableTriggers(agent)) {
    agent.pendingWakeTriggers = [];
    markDirtyAgent(state, agent.agentId);
    return null;
  }
  // Gate 3: Single-flight wake_lock (45s lease)
  if (agent.wakeLock.nonce !== null && agent.wakeLock.inFlightUntilMs > nowMs) {
    return null;
  }
  // Gate 4: real-time coalescing (overridable via localhost dev pacing)
  const coalesceMs = state.pacingOverrides?.wakeCoalesceMs ?? WAKE_COALESCE_MS;
  if (agent.lastWakeMs > 0 && nowMs - agent.lastWakeMs < coalesceMs) {
    return null;
  }
  // Gate 5: Daily Orbital Uplink Quota (reserve -> settle)
  return reserveQuotaAndIssueWake(state, agent, nowMs, events);
}

function onlyPreemptableTriggers(agent: AgentUnit): boolean {
  return agent.pendingWakeTriggers.every(
    (t) => t === "W4_CRITICAL_THRESHOLD" || t === "W2_QUEUE_EMPTY",
  );
}

function reserveQuotaAndIssueWake(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  events: DomainEvent[],
): WakeDecision | null {
  const q = agent.uplinkQuota;
  const projectedTurns = q.turnsUsedToday + q.reservedTurns + 1;
  const projectedTokens = q.tokensUsedToday + q.reservedTokens + DEFAULT_RESERVED_TOKENS;
  if (projectedTurns > q.dailyTurnsCap || projectedTokens > q.dailyTokensCap) {
    agent.lifecycleState = "BLACKOUT";
    agent.pendingWakeTriggers = [];
    markDirtyAgent(state, agent.agentId);
    emitEvent(state, events, {
      type: "BLACKOUT_ENTERED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `${agent.callsign} entered BLACKOUT — daily orbital uplink allocation exhausted`,
    });
    return null;
  }
  q.reservedTurns += 1;
  q.reservedTokens += DEFAULT_RESERVED_TOKENS;
  const wakeNonce = `${agent.agentId}:${state.clock.subtickCount}:${nowMs}`;
  agent.wakeLock = {
    nonce: wakeNonce,
    inFlightUntilMs: nowMs + WAKE_LEASE_MS,
    reservedTokens: DEFAULT_RESERVED_TOKENS,
  };
  agent.lastWakeMs = nowMs;
  const triggers = [...agent.pendingWakeTriggers];
  agent.pendingWakeTriggers = [];
  markDirtyAgent(state, agent.agentId);
  return {
    agentId: agent.agentId,
    wakeNonce,
    triggers,
    reservedTokens: DEFAULT_RESERVED_TOKENS,
  };
}
