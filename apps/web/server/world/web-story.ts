/** The public story of one chassis: what it did or said, and the thought behind it. */

import type { UnitDetail } from "@revirra/contract";
import type { AgentUnit } from "@revirra/kernel";
import type { ObserverLog } from "./observer-log.ts";
import { publicChannel, publicText } from "./public-text.ts";
import { epochLabel } from "./viewer-text.ts";

const MAX_MOMENTS = 12;

interface Moment {
  readonly subtick: number;
  readonly epochMin: number;
  action?: string;
  thought?: string;
  radio?: { readonly message: string; readonly channel: string };
}

function collectMoments(unitId: string, log: ObserverLog): Moment[] {
  const bySubtick = new Map<number, Moment>();
  const at = (subtick: number, epochMin: number): Moment => {
    const moment = bySubtick.get(subtick) ?? { subtick, epochMin };
    bySubtick.set(subtick, moment);
    return moment;
  };
  // The last of each kind wins: it is what the chassis settled on in that moment.
  for (const o of log.commandOutcomes) if (o.unitId === unitId && o.ok && o.action) at(o.subtick, o.epochMin).action = o.action;
  for (const t of log.transmissions) if (t.fromUnitId === unitId) at(t.subtick, t.epochMin).radio = { message: t.message, channel: t.channel };
  for (const t of log.thoughts) {
    const moment = t.unitId === unitId && t.diagNote ? bySubtick.get(t.subtick) : undefined;
    if (moment) moment.thought = t.diagNote;
  }
  const moments = [...bySubtick.values()].sort((a, b) => a.subtick - b.subtick);
  // A thought carried over several orders is told once, where it first came up.
  return moments.map((m, i) => (m.thought !== undefined && moments.slice(0, i).some((e) => e.thought === m.thought) ? { ...m, thought: "" } : m));
}

/** Newest first. A repeated action with nothing said is one moment, dated to when it began. */
export function buildUnitStory(agent: AgentUnit, log: ObserverLog): UnitDetail["timeline"] {
  const moments = collectMoments(agent.agentId, log);
  return moments
    .filter((m, i) => m.radio !== undefined || m.action !== moments[i - 1]?.action)
    .slice(-MAX_MOMENTS)
    .reverse()
    .map((m) => ({
      id: `tl-${agent.agentId}-${String(m.subtick)}`,
      epochLabel: epochLabel(m.epochMin),
      thought: publicText(m.thought ?? ""),
      ...(m.action ? { action: publicText(m.action) } : {}),
      ...(m.radio ? { radio: publicText(m.radio.message), radioChannel: publicChannel(m.radio.channel) } : {}),
    }));
}
