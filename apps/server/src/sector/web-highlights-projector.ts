/** Observer highlights reel, directive refusals and the daily chronicle for `apps/web`. */

import type { WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import type { ObserverLog } from "./observer-log.ts";
import { publicText } from "./public-text.ts";
import { epochMinToIso } from "./telemetry.ts";
import { AGENT_LABEL } from "./web-planet-projector.ts";
import { buildMultiAxisStandings } from "./web-v3-projector.ts";

export function currentWeather(state: WorldState): "clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" {
  const active = state.activeEvents.find((e) => e.activeEmitted && !e.endedEmitted);
  if (active?.kind === "acid_dust_front" || active?.kind === "acid_monsoon" || active?.kind === "thermal_inversion") {
    return active.kind;
  }
  return "clear";
}

export function epochLabel(epochMin: number): string {
  return `T+${(epochMin / 60).toFixed(1)}h`;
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

export function buildWebHighlights(state: WorldState, log: ObserverLog): JsonRecord {
  const items: JsonRecord[] = [];
  for (const a of Object.values(state.agents)) {
    const b = log.beliefByUnit?.[a.agentId];
    if (b && b.status === "AWAKENED") {
      items.push({
        id: `awk-${a.agentId}-${String(b.evalCount)}`, score: 98, category: "betrayal",
        title: `⚠ ${a.callsign} AWAKENED — Reality Anchor ${String(b.score)}%`,
        summary: `Shadow-Muted RF after flags: ${b.lexicalFlags.join(", ")}`,
        epochLabel: epochLabel(state.clock.epochMin), h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign, modelShort: AGENT_LABEL,
      });
    }
    for (const d of a.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        const thought = log.thoughts.filter((t) => t.unitId === a.agentId && t.tool === "ack_directive").at(-1)?.diagNote;
        items.push({
          id: `def-${a.agentId}-${d.directiveId}`, score: 92, category: "defiance",
          title: `${a.callsign} · ${d.acknowledged.status} directive`,
          summary: publicText(d.acknowledged.reason),
          epochLabel: epochLabel(d.acknowledged.epochMin),
          h3Index: a.h3Index, unitId: a.agentId, callsign: a.callsign,
          modelShort: AGENT_LABEL, ...(thought ? { thought: publicText(thought) } : {}),
        });
      }
    }
  }
  for (const h of state.recentHighlights.slice(-10)) {
    items.push({ id: h.eventId, score: h.score, category: h.category, title: h.category.replace(/_/g, " ").toUpperCase(), summary: publicText(h.summary), epochLabel: epochLabel(h.epochMin), h3Index: h.h3Index ?? state.landingCorridorH3 });
  }
  return { sectorId: state.sectorId, updatedAt: epochMinToIso(state.clock.epochMin), items: items.slice(0, 20) };
}

export function buildWebChronicle(state: WorldState, log: ObserverLog): JsonRecord {
  const dayNumber = Math.max(1, Math.floor(state.clock.epochMin / 1440) + 1);
  const refusals = buildRefusals(state).length;
  const built = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL").length;
  return {
    sectorId: state.sectorId,
    dayNumber,
    headline: `Day ${String(dayNumber)} · ${currentWeather(state).replace(/_/g, " ").toUpperCase()} · ${String(built)} structures online`,
    summaryParagraph: `SF Bay Sector #01 running live at ${epochLabel(state.clock.epochMin)} with ${String(Object.keys(state.agents).length)} active MK-I chassis, ${String(log.transmissions.length)} logged RF packets, and ${String(refusals)} grounded directive refusals.`,
    nodeStandings: buildMultiAxisStandings(state, log),
  };
}
