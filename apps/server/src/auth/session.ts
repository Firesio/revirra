/** HMAC-signed, expiring cookies for the Sponsor web session and the GitHub login round trip. */

import { isRecord, parseJson, readNumber, readString, toBase64Url } from "../util.ts";

export const SESSION_COOKIE = "rvr_session";
export const LOGIN_COOKIE = "rvr_login";
export const SESSION_TTL_SEC = 7 * 86_400;

export interface Sponsor {
  sponsor_id: string;
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data))));
}

/** Constant-time comparison for equal-length MACs. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sealCookie(secret: string, fields: Record<string, string | number>): Promise<string> {
  const body = encodeURIComponent(JSON.stringify(fields));
  return `${body}.${await hmac(secret, body)}`;
}

export async function openCookie(secret: string, value: string, purpose: string, nowMs: number): Promise<Record<string, unknown> | null> {
  const cut = value.lastIndexOf(".");
  const body = value.slice(0, cut);
  if (cut < 1 || !sameText(value.slice(cut + 1), await hmac(secret, body))) return null;
  const fields = parseJson(decodeURIComponent(body));
  if (!isRecord(fields) || readString(fields, "p") !== purpose || (readNumber(fields, "exp") ?? 0) < nowMs) return null;
  return fields;
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function cookieHeader(name: string, value: string, maxAgeSec: number, publicOrigin: string): string {
  const secure = publicOrigin.startsWith("https:") ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${String(maxAgeSec)}${secure}`;
}

export async function readSession(request: Request, secret: string | undefined, nowMs: number): Promise<Sponsor | null> {
  const value = readCookie(request, SESSION_COOKIE);
  if (!secret || !value) return null;
  const fields = await openCookie(secret, value, "session", nowMs);
  const sponsorId = fields ? readString(fields, "sub") : undefined;
  return sponsorId ? { sponsor_id: sponsorId } : null;
}
