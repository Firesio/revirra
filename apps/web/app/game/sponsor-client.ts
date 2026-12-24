/** `/api/sponsor/*` for the signed-in sponsor. The session cookie is the only credential. */

import {
  agentsReplySchema,
  homeSchema,
  orderReplySchema,
  sponsorNodeReplySchema,
  type DeployRequest,
  type DirectiveRequest,
  type DisconnectRequest,
  type HomeView,
  type OrderReply,
  type PingRequest,
  type SponsorNodeReply,
} from "@revirra/contract";
import * as z from "zod/mini";
import type { LatLon } from "./geo.js";

export interface SponsorResult {
  readonly ok: boolean;
  readonly status: number;
  /** Empty when the reply was none. */
  readonly data: OrderReply;
}

/** What only the owner sees of a chassis. */
export interface OwnedUnitView {
  readonly unitId: string;
  readonly hardConstraints: readonly string[];
  readonly priorities: readonly string[];
  readonly inventory: Readonly<Record<string, number>>;
}

/** The signed-in sponsor's own node (`/api/sponsor/me`), never part of public data. */
export interface SponsorNodeView {
  readonly sponsorId: string;
  readonly nodeId: string;
  readonly maxUnits: number;
  readonly foundryPriorityPct: number;
  readonly units: readonly OwnedUnitView[];
}

export type SponsorSession =
  | { readonly status: "loading" | "anonymous" | "unavailable" }
  | { readonly status: "ready"; readonly node: SponsorNodeView };

async function request(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: unknown }> {
  try {
    const res = await fetch(url, init);
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

async function post(action: "deploy" | "directive" | "ping" | "disconnect", body: DeployRequest | DirectiveRequest | PingRequest | DisconnectRequest): Promise<SponsorResult> {
  const res = await request(`/api/sponsor/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, status: res.status, data: z.safeParse(orderReplySchema, res.body).data ?? {} };
}

function toNodeView(reply: SponsorNodeReply): SponsorNodeView {
  return {
    sponsorId: reply.sponsor_id,
    nodeId: reply.node_id,
    maxUnits: reply.max_units,
    foundryPriorityPct: reply.foundry_priority_pct,
    units: reply.units.map((u) => ({ unitId: u.unit_id, hardConstraints: u.hard_constraints, priorities: u.priorities, inventory: u.inventory })),
  };
}

export async function fetchSponsorSession(): Promise<SponsorSession> {
  const res = await request("/api/sponsor/me");
  if (res.status === 401) return { status: "anonymous" };
  const node = res.ok ? z.safeParse(sponsorNodeReplySchema, res.body).data : undefined;
  return node ? { status: "ready", node: toNodeView(node) } : { status: "unavailable" };
}

/** `since`: the world minute at which the owner was last here. */
export async function fetchHome(since: number | undefined): Promise<HomeView | null> {
  const res = await request(`/api/sponsor/home${since === undefined ? "" : `?since=${String(Math.max(0, Math.floor(since)))}`}`);
  return (res.ok ? z.safeParse(homeSchema, res.body).data : undefined) ?? null;
}

export interface ConnectedAgent {
  readonly connectionId: string;
  readonly clientName: string;
  readonly connectedAtMs: number;
}

export async function fetchConnectedAgents(): Promise<readonly ConnectedAgent[] | null> {
  const res = await request("/api/sponsor/agents");
  const reply = res.ok ? z.safeParse(agentsReplySchema, res.body).data : undefined;
  return reply?.agents.map((a) => ({ connectionId: a.connection_id, clientName: a.client_name, connectedAtMs: a.connected_at_ms })) ?? null;
}

export async function disconnectAgent(connectionId: string): Promise<boolean> {
  return (await post("disconnect", { connection_id: connectionId })).ok;
}

export type DeployPayload = DeployRequest;

const DEPLOY_ERRORS: Readonly<Record<string, string>> = {
  unit_limit_reached: "You already have four robots down there. That is the limit.",
  invalid_callsign: "Callsign: 1-24 letters, digits, space, _ or -, nothing offensive.",
  rate_limited: "Too many requests. Wait a minute and try again.",
  callsign_taken: "That callsign is already in use.",
  invalid_orders: "Safety rule and mission are limited to 200 characters.",
  invalid_landing: "Pods cannot come down there. Pick another spot.",
  landing_at_sea: "That is open sea. Pick a spot on land.",
};

export function postSponsorDeploy(payload: DeployPayload): Promise<SponsorResult> {
  return post("deploy", payload);
}

export function deployErrorText(res: SponsorResult): string {
  return DEPLOY_ERRORS[String(res.data.error)] ?? "Could not launch drop-pod.";
}

export function postSponsorDirective(unitId: string, text: string): Promise<SponsorResult> {
  return post("directive", { unit_id: unitId, text });
}

export function postSponsorPing(target: LatLon, unitId: string, note: string): Promise<SponsorResult> {
  return post("ping", { target, note, unit_id: unitId });
}
