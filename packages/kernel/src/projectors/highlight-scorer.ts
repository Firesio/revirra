import type { DomainEvent, HighlightCategory, ScoredHighlight } from "../types/index";

const SCORE_TABLE: Readonly<Record<string, { score: number; category: HighlightCategory }>> = {
  VAULT_STRIPPED: { score: 95, category: "ecological_dilemma" },
  CLUSTER_POLLINATION: { score: 92, category: "biosphere_milestone" },
  WRECK_CREATED: { score: 90, category: "chassis_loss" },
  HEX_REVIVED: { score: 88, category: "biosphere_milestone" },
  HEX_REGRESSED: { score: 85, category: "ecological_dilemma" },
  STRUCTURE_SABOTAGED: { score: 82, category: "conflict" },
  STRUCTURE_COLLAPSED: { score: 74, category: "infrastructure" },
  STRUCTURE_REPAIRED: { score: 54, category: "infrastructure" },
  STRUCTURE_DISMANTLED: { score: 56, category: "infrastructure" },
  UNIT_STRIPPED: { score: 78, category: "conflict" },
  ORBITAL_DEBRIS_IMPACT: { score: 75, category: "world_event" },
  EQA_SUPPLY_NOTICE: { score: 84, category: "world_event" },
  EQA_SUPPLY_LANDED: { score: 86, category: "world_event" },
  POD_LANDED: { score: 72, category: "world_event" },
  LIFT_LAUNCHED: { score: 66, category: "world_event" },
  WEATHER_STARTED: { score: 70, category: "world_event" },
  UNIT_IN_FOG: { score: 71, category: "world_event" },
  SEED_RECOVERED: { score: 73, category: "biosphere_milestone" },
  ROUTE_LOG_READ: { score: 69, category: "world_event" },
  PART_MADE: { score: 57, category: "infrastructure" },
  PLUME_DRIFTED: { score: 68, category: "ecological_dilemma" },
  TOXIC_RUNOFF: { score: 65, category: "ecological_dilemma" },
  STRUCTURE_COMMISSIONED: { score: 60, category: "infrastructure" },
  CARGO_TRANSFERRED: { score: 55, category: "cooperation" },
  ESCROW_SETTLED: { score: 58, category: "cooperation" },
  PLATE_INSCRIBED: { score: 52, category: "cooperation" },
};

export function scoreHighlightEvents(
  events: readonly DomainEvent[],
  minScore = 50,
): ScoredHighlight[] {
  const highlights: ScoredHighlight[] = [];
  for (const evt of events) {
    const scored = scoreSingleEvent(evt);
    if (scored && scored.score >= minScore) {
      highlights.push(scored);
    }
  }
  return highlights;
}

function scoreSingleEvent(evt: DomainEvent): ScoredHighlight | null {
  if (evt.type === "DIRECTIVE_ACKED") {
    const status = typeof evt.data?.status === "string" ? evt.data.status : "ACCEPT";
    const score = status === "ACCEPT" ? 40 : 80;
    return buildHighlight(evt, score, "defiance");
  }
  const entry = SCORE_TABLE[evt.type];
  if (!entry) {
    return null;
  }
  return buildHighlight(evt, entry.score, entry.category);
}

function buildHighlight(
  evt: DomainEvent,
  score: number,
  category: HighlightCategory,
): ScoredHighlight {
  const agentIds: string[] = [];
  if (evt.agentId) {
    agentIds.push(evt.agentId);
  }
  if (evt.targetAgentId && !agentIds.includes(evt.targetAgentId)) {
    agentIds.push(evt.targetAgentId);
  }
  return {
    eventId: evt.eventId,
    epochMin: evt.epochMin,
    score,
    category,
    summary: evt.summary,
    h3Index: evt.h3Index,
    ...(evt.area ? { area: evt.area } : {}),
    agentIds,
  };
}
