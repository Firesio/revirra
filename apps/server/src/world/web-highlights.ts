/** Observer highlights reel, directive refusals and the daily chronicle for `apps/web`. */

import type { ScoredHighlight, WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { cellCentre } from "./earth-grid.ts";
import type { ObserverLog } from "./observer-log.ts";
import { publicText } from "./public-text.ts";
import { dayNumber, epochLabel, highlightSentence } from "./viewer-text.ts";
import { buildMultiAxisStandings, type HabitableStats } from "./web-charter.ts";

export function buildRefusals(state: WorldState): JsonRecord[] {
  const out: JsonRecord[] = [];
  for (const a of Object.values(state.agents)) {
    for (const d of a.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        out.push({ callsign: a.callsign, status: d.acknowledged.status, reason: publicText(d.acknowledged.reason) });
      }
    }
  }
  return out;
}

interface Highlight {
  readonly epochMin: number;
  readonly item: JsonRecord;
}

function awakenings(state: WorldState, log: ObserverLog): Highlight[] {
  return Object.values(state.agents).flatMap((a) => {
    const b = log.beliefByUnit?.[a.agentId];
    if (b?.status !== "AWAKENED") return [];
    const since = b.awakenedAtEpochMin ?? 0;
    return [{ epochMin: since, item: {
      id: `awk-${a.agentId}-${String(since)}`, score: 98, category: "betrayal",
      title: `${a.callsign} no longer believes in its world`, summary: `Reality Anchor down to ${String(b.score)}%. Its radio is cut off from the others.`,
      ...cellCentre(a.h3Index), unitId: a.agentId, callsign: a.callsign,
    } }];
  });
}

function refusedOrders(state: WorldState, log: ObserverLog): Highlight[] {
  return Object.values(state.agents).flatMap((a) => a.directives.flatMap((d) => {
    const ack = d.acknowledged;
    if (!ack || ack.status === "ACCEPT") return [];
    const thought = log.thoughts.filter((t) => t.unitId === a.agentId && t.tool === "ack_directive").at(-1)?.diagNote;
    return [{ epochMin: ack.epochMin, item: {
      id: `def-${a.agentId}-${d.directiveId}`, score: 92, category: "defiance",
      title: ack.status === "DECLINE" ? `${a.callsign} refused an order` : `${a.callsign} changed an order`, summary: publicText(ack.reason),
      ...cellCentre(a.h3Index), unitId: a.agentId, callsign: a.callsign, ...(thought ? { thought: publicText(thought) } : {}),
    } }];
  }));
}

/** A front is told from its middle, with its size, so a viewer can be shown all of it. */
function whereOf(h: ScoredHighlight): JsonRecord {
  if (h.h3Index) return { ...cellCentre(h.h3Index) };
  return h.area ? { lat: Number(h.area.lat.toFixed(3)), lon: Number(h.area.lon.toFixed(3)), radiusKm: Math.round(h.area.radiusKm) } : {};
}

const MAX_TURNING_POINTS = 10;

/** World turning points, a repeated one told once. Refusals are told by `refusedOrders`, with the reason attached. */
function turningPoints(state: WorldState): Highlight[] {
  const told = new Map<string, { latest: ScoredHighlight; times: number }>();
  for (const h of state.recentHighlights.filter((r) => r.category !== "defiance")) {
    const title = highlightSentence(h.summary);
    told.set(title, { latest: h, times: (told.get(title)?.times ?? 0) + 1 });
  }
  return [...told].sort(([, a], [, b]) => a.latest.epochMin - b.latest.epochMin).slice(-MAX_TURNING_POINTS).map(([title, { latest: h, times }]) => {
    const unit = state.agents[h.agentIds[0] ?? ""];
    return { epochMin: h.epochMin, item: {
      id: h.eventId, score: h.score, category: h.category, title, summary: times > 1 ? `It has happened ${String(times)} times lately.` : "", ...whereOf(h),
      ...(unit ? { unitId: unit.agentId, callsign: unit.callsign } : {}),
    } };
  });
}

/** Newest first. */
export function buildHighlights(state: WorldState, log: ObserverLog): JsonRecord[] {
  return [...awakenings(state, log), ...refusedOrders(state, log), ...turningPoints(state)]
    .sort((a, b) => b.epochMin - a.epochMin)
    .slice(0, 20)
    .map(({ epochMin, item }) => ({ ...item, epochMin, epochLabel: epochLabel(epochMin) }));
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

export function buildChronicle(state: WorldState, log: ObserverLog, stats: HabitableStats): JsonRecord {
  const day = dayNumber(state.clock.epochMin);
  const refusals = buildRefusals(state).length;
  const built = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL").length;
  const living = Object.values(state.cells).filter((c) => c.isGreenHex).length;
  const storms = state.activeEvents.filter((e) => e.activeEmitted && !e.endedEmitted).length;
  return {
    dayNumber: day,
    headline: `Day ${String(day)}, ${storms > 0 ? `${count(storms, "storm")} raging` : "quiet skies"}`,
    summaryParagraph: [
      `${count(Object.keys(state.agents).length, "robot")} at work, ${count(built, "structure")} online.`,
      living > 0 ? `${count(living, "patch", "patches")} of land brought back to life.` : "No land has come back to life yet.",
      ...(refusals > 0 ? [`${count(refusals, "order")} refused or changed.`] : []),
    ].join(" "),
    nodeStandings: buildMultiAxisStandings(state, log, stats),
  };
}
