/** Rolling observer record of notes, radio and command outcomes: spectators only, never agents. */

import type { AgentUnit, StepResult } from "@revirra/kernel";
import { isRecord, readNumber, readString } from "../util.ts";

const MAX_THOUGHTS = 120;
const MAX_TRANSMISSIONS = 120;
const MAX_OUTCOMES = 200;

interface ObserverThought {
  subtick: number;
  epochMin: number;
  unitId: string;
  callsign: string;
  tool: string;
  diagNote: string;
}

interface ObserverTransmission {
  subtick: number;
  epochMin: number;
  fromUnitId: string;
  fromCallsign: string;
  scope: string;
  channel: string;
  message: string;
  recipients: number;
  /** Chassis that heard it and were named in it. */
  to?: string[];
}

interface ObserverCommandOutcome {
  subtick: number;
  epochMin: number;
  unitId: string;
  tool: string;
  ok: boolean;
  summary: string;
  /** Viewer wording; empty for routine console work. */
  action: string;
}

export interface ObserverLog {
  thoughts: ObserverThought[];
  transmissions: ObserverTransmission[];
  commandOutcomes: ObserverCommandOutcome[];
}

function pushCapped<T>(list: T[], item: T, max: number): void {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
}

export function recordThought(log: ObserverLog, clock: { subtickCount: number; epochMin: number }, agent: AgentUnit, tool: string, diagNote: string): void {
  pushCapped(log.thoughts, { subtick: clock.subtickCount, epochMin: clock.epochMin, unitId: agent.agentId, callsign: agent.callsign, tool, diagNote }, MAX_THOUGHTS);
}

export function recordOutcomes(log: ObserverLog, unitId: string, res: StepResult, action: string): void {
  for (const outcome of res.commandResults) {
    const summary = outcome.ok ? (outcome.summary ?? "ok") : `${outcome.fault?.code ?? "REJECTED"}: ${outcome.fault?.message ?? ""}`;
    pushCapped(log.commandOutcomes, { subtick: res.state.clock.subtickCount, epochMin: res.state.clock.epochMin, unitId, tool: outcome.tool, ok: outcome.ok, summary: summary.slice(0, 200), action }, MAX_OUTCOMES);
  }
}

export function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

/** Call sign and node that the orbital beacon puts before every message; the log keeps them apart. */
const BEACON_HEADER = /^\[CH-00 [^\]]*\]\s*/;

/** Whom the words were meant for: those who heard them and were called by name. */
function addressees(res: StepResult, heardBy: readonly string[], message: string): string[] {
  const words = message.toUpperCase();
  return heardBy.filter((id) => {
    const callsign = res.state.agents[id]?.callsign.toUpperCase();
    return callsign !== undefined && words.includes(callsign);
  });
}

/** Returns, for each message, the chassis it was addressed to. */
export function recordTransmissions(log: ObserverLog, agent: AgentUnit, res: StepResult): string[][] {
  const addressed: string[][] = [];
  for (const ev of res.events) {
    if (ev.type !== "RF_TRANSMITTED") continue;
    const data = ev.data ?? {};
    const message = typeof data["message"] === "string" ? data["message"].replace(BEACON_HEADER, "") : "";
    const to = addressees(res, stringsOf(data["recipientIds"]), message);
    addressed.push(to);
    pushCapped(log.transmissions, {
      subtick: res.state.clock.subtickCount,
      epochMin: res.state.clock.epochMin,
      fromUnitId: agent.agentId,
      fromCallsign: agent.callsign,
      scope: typeof data["scope"] === "string" ? data["scope"] : "local",
      channel: typeof data["channel"] === "string" ? data["channel"] : "local",
      message,
      recipients: typeof data["recipients"] === "number" ? data["recipients"] : 0,
      to,
    }, MAX_TRANSMISSIONS);
  }
  return addressed;
}

function records(raw: unknown): Record<string, unknown>[] {
  return Array.isArray(raw) ? raw.filter(isRecord) : [];
}

export function parseObserverLog(raw: unknown): ObserverLog {
  const source = isRecord(raw) ? raw : {};
  const str = (r: Record<string, unknown>, key: string, fallback = ""): string => readString(r, key) ?? fallback;
  const num = (r: Record<string, unknown>, key: string): number => readNumber(r, key) ?? 0;
  return {
    thoughts: records(source["thoughts"]).map((r) => ({
      subtick: num(r, "subtick"), epochMin: num(r, "epochMin"), unitId: str(r, "unitId"), callsign: str(r, "callsign"), tool: str(r, "tool"), diagNote: str(r, "diagNote"),
    })),
    transmissions: records(source["transmissions"]).map((r) => ({
      subtick: num(r, "subtick"), epochMin: num(r, "epochMin"), fromUnitId: str(r, "fromUnitId"), fromCallsign: str(r, "fromCallsign"),
      scope: str(r, "scope", "local"), channel: str(r, "channel", "local"), message: str(r, "message"), recipients: num(r, "recipients"), to: stringsOf(r["to"]),
    })),
    commandOutcomes: records(source["commandOutcomes"]).map((r) => ({
      subtick: num(r, "subtick"), epochMin: num(r, "epochMin"), unitId: str(r, "unitId"), tool: str(r, "tool"), ok: r["ok"] === true, summary: str(r, "summary"), action: str(r, "action"),
    })),
  };
}
