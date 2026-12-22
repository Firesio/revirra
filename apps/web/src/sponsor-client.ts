/** `/api/sponsor/*` for the signed-in sponsor. The session cookie is the only credential. */

import type { LatLon } from "./geo.js";
import type { LoadoutId, OwnedUnitView, SponsorNodeView } from "./types.js";

export interface SponsorResult {
  readonly ok: boolean;
  readonly status: number;
  readonly data: Record<string, unknown>;
}

export interface DeployPayload {
  readonly loadout: LoadoutId;
  readonly callsign?: string | undefined;
  readonly safety_rule: string;
  readonly mission: string;
  /** Left out, the pod comes down near somebody. */
  readonly landing?: LatLon | undefined;
}

export type SponsorSession =
  | { readonly status: "loading" | "anonymous" | "unavailable" }
  | { readonly status: "ready"; readonly node: SponsorNodeView };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function request(url: string, init?: RequestInit): Promise<SponsorResult> {
  try {
    const res = await fetch(url, init);
    const parsed: unknown = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: isObject(parsed) ? parsed : {} };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

function post(action: "deploy" | "directive" | "ping" | "disconnect", body: object): Promise<SponsorResult> {
  return request(`/api/sponsor/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function parseOwnedUnit(raw: Record<string, unknown>): OwnedUnitView {
  const inventory: Record<string, number> = {};
  if (isObject(raw["inventory"])) for (const [item, qty] of Object.entries(raw["inventory"])) if (typeof qty === "number") inventory[item] = qty;
  return { unitId: String(raw["unit_id"]), hardConstraints: strings(raw["hard_constraints"]), priorities: strings(raw["priorities"]), inventory };
}

export function parseSponsorNode(data: Record<string, unknown>): SponsorNodeView | null {
  const { sponsor_id: sponsorId, node_id: nodeId, max_units: maxUnits, units } = data;
  if (typeof sponsorId !== "string" || typeof nodeId !== "string" || typeof maxUnits !== "number" || !Array.isArray(units)) return null;
  return {
    sponsorId,
    nodeId,
    maxUnits,
    foundryPriorityPct: typeof data["foundry_priority_pct"] === "number" ? data["foundry_priority_pct"] : 0,
    units: units.filter(isObject).map(parseOwnedUnit),
  };
}

export async function fetchSponsorSession(): Promise<SponsorSession> {
  const res = await request("/api/sponsor/me");
  if (res.status === 401) return { status: "anonymous" };
  const node = res.ok ? parseSponsorNode(res.data) : null;
  return node ? { status: "ready", node } : { status: "unavailable" };
}

export interface ConnectedAgent {
  readonly connectionId: string;
  readonly clientName: string;
  readonly connectedAtMs: number;
}

export async function fetchConnectedAgents(): Promise<readonly ConnectedAgent[] | null> {
  const res = await request("/api/sponsor/agents");
  const agents = res.data["agents"];
  if (!res.ok || !Array.isArray(agents)) return null;
  return agents.filter(isObject).map((a) => ({ connectionId: String(a["connection_id"]), clientName: String(a["client_name"]), connectedAtMs: Number(a["connected_at_ms"]) }));
}

export async function disconnectAgent(connectionId: string): Promise<boolean> {
  return (await post("disconnect", { connection_id: connectionId })).ok;
}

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
  return DEPLOY_ERRORS[String(res.data["error"])] ?? "Could not launch drop-pod.";
}

export function postSponsorDirective(unitId: string, text: string): Promise<SponsorResult> {
  return post("directive", { unit_id: unitId, text });
}

export function postSponsorPing(target: LatLon, unitId: string, note: string): Promise<SponsorResult> {
  return post("ping", { target, note, unit_id: unitId });
}
