/** Observer highlights reel, directive refusals and the daily chronicle for `apps/web`. */

import type { WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import type { ObserverLog } from "./observer-log.ts";
import { publicText } from "./public-text.ts";
import { epochMinToIso } from "./telemetry.ts";
import { epochLabel, highlightSentence } from "./viewer-text.ts";
import { AGENT_LABEL } from "./web-planet-projector.ts";
import { buildMultiAxisStandings } from "./web-v3-projector.ts";

export function currentWeather(state: WorldState): "clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" {
  const active = state.activeEvents.find((e) => e.activeEmitted && !e.endedEmitted);
  if (active?.kind === "acid_dust_front" || active?.kind === "acid_monsoon" || active?.kind === "thermal_inversion") {
    return active.kind;
  }
  return "clear";
}

export function buildRefusals(state: WorldState): JsonRecord[] {
  const out: JsonRecord[] = [];
  for (const a of Object.values(state.agents)) {
    for (const d of a.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        out.push({ callsign: a.callsign, directive: publicText(d.text), status: d.acknowledged.status, reason: publicText(d.acknowledged.reason), provedRight: d.acknowledged.status === "DECLINE", h3Index: a.h3Index });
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
    return [{ epochMin: state.clock.epochMin, item: {
      id: `awk-${a.agentId}-${String(b.evalCount)}`, score: 98, category: "betrayal",
      title: `${a.callsign} no longer believes in its world`, summary: `Reality Anchor down to ${String(b.score)}%. Its radio is cut off from the others.`,
      h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign, modelShort: AGENT_LABEL,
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
      h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign, modelShort: AGENT_LABEL, ...(thought ? { thought: publicText(thought) } : {}),
    } }];
  }));
}

/** World turning points. Refusals are told by `refusedOrders`, with the reason attached. */
function turningPoints(state: WorldState): Highlight[] {
  return state.recentHighlights.filter((h) => h.category !== "defiance").slice(-10).map((h) => {
    const unit = state.agents[h.agentIds[0] ?? ""];
    return { epochMin: h.epochMin, item: {
      id: h.eventId, score: h.score, category: h.category, title: highlightSentence(h.summary), summary: "", h3Index: h.h3Index ?? state.landingCorridorH3,
      ...(unit ? { unitId: unit.agentId, callsign: unit.callsign, modelShort: AGENT_LABEL } : {}),
    } };
  });
}

export function buildWebHighlights(state: WorldState, log: ObserverLog): JsonRecord {
  const items = [...awakenings(state, log), ...refusedOrders(state, log), ...turningPoints(state)]
    .sort((a, b) => b.epochMin - a.epochMin)
    .slice(0, 20)
    .map(({ epochMin, item }) => ({ ...item, epochLabel: epochLabel(epochMin) }));
  return { sectorId: state.sectorId, updatedAt: epochMinToIso(state.clock.epochMin), items };
}

const WEATHER_PHRASE = { clear: "clear skies", acid_dust_front: "a dust storm overhead", acid_monsoon: "acid rain falling", thermal_inversion: "haze trapped over the bay" } as const;

function count(n: number, one: string, many = `${one}s`): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

export function buildWebChronicle(state: WorldState, log: ObserverLog): JsonRecord {
  const dayNumber = Math.floor(state.clock.epochMin / 1440) + 1;
  const refusals = buildRefusals(state).length;
  const built = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL").length;
  const living = Object.values(state.cells).filter((c) => c.isGreenHex).length;
  return {
    sectorId: state.sectorId,
    dayNumber,
    headline: `Day ${String(dayNumber)}, ${WEATHER_PHRASE[currentWeather(state)]}`,
    summaryParagraph: [
      `${count(Object.keys(state.agents).length, "chassis", "chassis")} at work, ${count(built, "structure")} online.`,
      living > 0 ? `${count(living, "patch", "patches")} of land brought back to life.` : "No land has come back to life yet.",
      ...(refusals > 0 ? [`${count(refusals, "order")} refused or changed.`] : []),
    ].join(" "),
    nodeStandings: buildMultiAxisStandings(state, log),
  };
}
