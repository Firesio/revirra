/** Who may call: allowed origins and the two request budgets. */

import type { GatewayContext } from "./context.ts";
import { isLocalDevRequest } from "./util.ts";

export function isOriginAllowed(origin: string | undefined, allowedCsv: string): boolean {
  if (!origin) return false;
  return allowedCsv.split(",").map((s) => s.trim()).includes(origin);
}

/** CSRF guard of every request that changes something on the strength of the session cookie. */
export function isWriteAllowed(c: GatewayContext): boolean {
  return isOriginAllowed(c.req.header("origin"), c.env.ALLOWED_ORIGINS) || isLocalDevRequest(c.env.PUBLIC_ORIGIN, new URL(c.req.url));
}

/** One budget per sponsor, shared by their agents and the web console. */
export async function isSponsorLimited(env: Env, sponsorId: string): Promise<boolean> {
  return env.SPONSOR_LIMITER ? !(await env.SPONSOR_LIMITER.limit({ key: sponsorId })).success : false;
}

/** Sign-in and token endpoints are budgeted per address: nobody is signed in yet. */
export async function isAuthLimited(c: GatewayContext): Promise<boolean> {
  if (!c.env.AUTH_LIMITER) return false;
  const key = c.req.header("cf-connecting-ip") ?? "unknown";
  return !(await c.env.AUTH_LIMITER.limit({ key })).success;
}
