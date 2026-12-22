/** Sponsor node ownership rules and `directive` / `ping` kernel envelopes. */

import type { DirectiveRequest, PingRequest } from "@revirra/contract";
import { maskSponsorOperatorTag, sanitizeNodeId, type KernelEnvelope, type WorldState } from "@revirra/kernel";
import { cellAt } from "./earth-grid.ts";

const MAX_DIRECTIVE_CHARS = 200;
const MAX_NOTE_CHARS = 200;
/** One-way light delay from the Trust's station, in minutes. */
const LIGHT_DELAY_MIN = 20;

export function sponsorNodeId(sponsorId: string): string {
  return sanitizeNodeId(sponsorId) || "node-local";
}

export type OwnedUnitResult =
  | { ok: true; unitId: string }
  | { ok: false; error: "unit_not_found" | "unit_not_owned"; status: 403 | 404 };

/** Resolves the chassis a sponsor may command, by id or callsign; defaults to the first live chassis on their own node. */
export function resolveOwnedUnit(state: WorldState, sponsorId: string, requested: string | undefined): OwnedUnitResult {
  const nodeId = sponsorNodeId(sponsorId);
  const wanted = requested?.toLowerCase();
  const agent = requested
    ? (state.agents[requested] ?? Object.values(state.agents).find((a) => a.callsign.toLowerCase() === wanted))
    : Object.values(state.agents).find((a) => a.nodeId === nodeId && a.lifecycleState !== "DESTROYED");
  if (!agent) return { ok: false, error: "unit_not_found", status: 404 };
  if (agent.nodeId !== nodeId) return { ok: false, error: "unit_not_owned", status: 403 };
  return { ok: true, unitId: agent.agentId };
}

/** What a directive or a ping may carry. */
export type SignalPayload = DirectiveRequest & PingRequest;

interface SponsorSignalInput {
  kind: "directive" | "ping";
  unitId: string;
  sponsorId: string;
  payload: SignalPayload;
  nowMs: number;
}

export function buildSponsorEnvelope(state: WorldState, input: SponsorSignalInput): KernelEnvelope {
  const { unitId: agentId, payload, nowMs } = input;
  if (input.kind === "ping") {
    const targetH3 = payload.target ? cellAt(payload.target) : (state.agents[agentId]?.h3Index ?? "");
    const note = (payload.note ?? "Orbital survey ping").slice(0, MAX_NOTE_CHARS);
    return { type: "ORBITAL_PING", agentId, targetH3, note, nowMs };
  }
  return {
    type: "SPONSOR_DIRECTIVE",
    agentId,
    directiveId: `dir_${String(nowMs)}`,
    sponsorOperatorTag: maskSponsorOperatorTag(input.sponsorId),
    text: (payload.text ?? "Review local survey data.").slice(0, MAX_DIRECTIVE_CHARS),
    lightDelayMin: Math.max(1, Math.min(45, payload.light_delay_min ?? LIGHT_DELAY_MIN)),
    nowMs,
  };
}
