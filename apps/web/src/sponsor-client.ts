/** `/api/sponsor/*` for the signed-in sponsor. The session cookie is the only credential. */

import type { LoadoutId, SponsorNodeView } from "./types.js";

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

function post(action: "deploy" | "directive" | "ping", body: object): Promise<SponsorResult> {
  return request(`/api/sponsor/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function parseSponsorNode(data: Record<string, unknown>): SponsorNodeView | null {
  const { sponsor_id: sponsorId, node_id: nodeId, max_units: maxUnits, units } = data;
  if (typeof sponsorId !== "string" || typeof nodeId !== "string" || typeof maxUnits !== "number" || !Array.isArray(units)) return null;
  return {
    sponsorId,
    nodeId,
    maxUnits,
    relayCharges: typeof data["relay_charges"] === "number" ? data["relay_charges"] : 0,
    foundryPriorityPct: typeof data["foundry_priority_pct"] === "number" ? data["foundry_priority_pct"] : 0,
    unitIds: units.filter(isObject).map((u) => String(u["unit_id"])),
  };
}

export async function fetchSponsorSession(): Promise<SponsorSession> {
  const res = await request("/api/sponsor/me");
  if (res.status === 401) return { status: "anonymous" };
  const node = res.ok ? parseSponsorNode(res.data) : null;
  return node ? { status: "ready", node } : { status: "unavailable" };
}

const DEPLOY_ERRORS: Readonly<Record<string, string>> = {
  unit_limit_reached: "Your node already has its full set of chassis.",
  invalid_callsign: "Callsign: 1-24 letters, digits, space, _ or -.",
  callsign_taken: "That callsign is already in use.",
  invalid_orders: "Safety rule and mission are limited to 200 characters.",
};

export function postSponsorDeploy(payload: DeployPayload): Promise<SponsorResult> {
  return post("deploy", payload);
}

export function deployErrorText(res: SponsorResult): string {
  return DEPLOY_ERRORS[String(res.data["error"])] ?? "Could not launch drop-pod.";
}

export function postSponsorDirective(unitId: string, text: string): Promise<SponsorResult> {
  return post("directive", { unit_id: unitId, text, light_delay_min: 1 });
}

/** Without `unitId` the sector sends the ping to the sponsor's first chassis. */
export function postSponsorPing(targetH3: string, unitId: string | undefined, note: string): Promise<SponsorResult> {
  return post("ping", { target_h3: targetH3, note, ...(unitId ? { unit_id: unitId } : {}) });
}
