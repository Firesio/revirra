/** Sponsor node ownership rules and `directive` / `ping` kernel envelopes. */

import { sanitizeNodeId, type KernelEnvelope, type WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";

export function sponsorNodeId(sponsorId: string): string {
  return sanitizeNodeId(sponsorId) || "node-local";
}

export type OwnedUnitResult =
  | { ok: true; unitId: string }
  | { ok: false; error: "unit_not_found" | "unit_not_owned"; status: 403 | 404 };

/** Resolves the chassis a sponsor may command; defaults to the first live chassis on their own node. */
export function resolveOwnedUnit(state: WorldState, sponsorId: string, requested: string | undefined): OwnedUnitResult {
  const nodeId = sponsorNodeId(sponsorId);
  const agent = requested
    ? state.agents[requested]
    : Object.values(state.agents).find((a) => a.nodeId === nodeId && a.lifecycleState !== "DESTROYED");
  if (!agent) return { ok: false, error: "unit_not_found", status: 404 };
  if (agent.nodeId !== nodeId) return { ok: false, error: "unit_not_owned", status: 403 };
  return { ok: true, unitId: agent.agentId };
}

export interface SponsorSignalInput {
  kind: "directive" | "ping";
  unitId: string;
  sponsorId: string;
  payload: JsonRecord;
  nowMs: number;
}

export function buildSponsorEnvelope(state: WorldState, input: SponsorSignalInput): KernelEnvelope {
  const { unitId: agentId, payload, nowMs } = input;
  if (input.kind === "ping") {
    const targetH3 = readString(payload, "target_h3") ?? state.landingCorridorH3;
    const note = readString(payload, "note") ?? "Orbital survey ping";
    return { type: "ORBITAL_PING", agentId, targetH3, note, nowMs };
  }
  return {
    type: "SPONSOR_DIRECTIVE",
    agentId,
    directiveId: readString(payload, "directive_id") ?? `dir_${String(nowMs)}`,
    sponsorOperatorTag: input.sponsorId,
    text: readString(payload, "text") ?? "Review local survey data.",
    lightDelayMin: readNumber(payload, "light_delay_min") ?? 20,
    nowMs,
  };
}
