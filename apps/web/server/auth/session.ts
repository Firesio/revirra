/** Signed, expiring cookies for the Sponsor web session and the GitHub login round trip. */

import { getSignedCookie, setCookie, setSignedCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import * as z from "zod/mini";
import type { GatewayContext } from "../context.ts";
import { parseJson } from "../util.ts";

const SESSION_COOKIE = "rvr_session";
const LOGIN_COOKIE = "rvr_login";
const SESSION_TTL_SEC = 7 * 86_400;
const LOGIN_TTL_SEC = 600;

/** The signature covers the cookie's name, so one cookie cannot stand in for another. */
const sessionSchema = z.object({ sub: z.string().check(z.minLength(1)), exp: z.number() });
const loginSchema = z.object({ s: z.string(), r: z.string(), exp: z.number() });

export interface Sponsor {
  sponsor_id: string;
}

function cookieOptions(c: GatewayContext, maxAge: number): CookieOptions {
  return { path: "/", httpOnly: true, sameSite: "Lax", maxAge, secure: c.env.PUBLIC_ORIGIN.startsWith("https:") };
}

async function readSigned<T extends { exp: number }>(c: GatewayContext, secret: string, name: string, schema: z.ZodMiniType<T>, nowMs: number): Promise<T | null> {
  const value = await getSignedCookie(c, secret, name);
  if (!value) return null;
  const parsed = z.safeParse(schema, parseJson(value));
  return parsed.success && parsed.data.exp >= nowMs ? parsed.data : null;
}

export async function startSession(c: GatewayContext, secret: string, sponsorId: string, nowMs: number): Promise<void> {
  const value = JSON.stringify({ sub: sponsorId, exp: nowMs + SESSION_TTL_SEC * 1000 });
  await setSignedCookie(c, SESSION_COOKIE, value, secret, cookieOptions(c, SESSION_TTL_SEC));
}

export function endSession(c: GatewayContext): void {
  setCookie(c, SESSION_COOKIE, "", cookieOptions(c, 0));
}

export async function readSession(c: GatewayContext, secret: string, nowMs: number): Promise<Sponsor | null> {
  const session = await readSigned(c, secret, SESSION_COOKIE, sessionSchema, nowMs);
  return session ? { sponsor_id: session.sub } : null;
}

/** What has to survive the trip to GitHub and back. */
export async function startLoginTrip(c: GatewayContext, secret: string, state: string, returnTo: string, nowMs: number): Promise<void> {
  const value = JSON.stringify({ s: state, r: returnTo, exp: nowMs + LOGIN_TTL_SEC * 1000 });
  await setSignedCookie(c, LOGIN_COOKIE, value, secret, cookieOptions(c, LOGIN_TTL_SEC));
}

export function endLoginTrip(c: GatewayContext): void {
  setCookie(c, LOGIN_COOKIE, "", cookieOptions(c, 0));
}

export async function readLoginTrip(c: GatewayContext, secret: string, nowMs: number): Promise<{ state: string; returnTo: string } | null> {
  const trip = await readSigned(c, secret, LOGIN_COOKIE, loginSchema, nowMs);
  return trip ? { state: trip.s, returnTo: trip.r } : null;
}
