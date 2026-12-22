/** Shared cast-free JSON, crypto, `<untrusted_rf>` escaping, and `< 1 KB` structured logger utilities. */

import type { JsonRecord, VersionMetadata } from "./cf-types.ts";

const MAX_LOG_BYTES = 980;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseJson(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

export function readString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function readNumber(record: JsonRecord, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readStringArray(record: JsonRecord, key: string): string[] | undefined {
  const value = record[key];
  if (!Array.isArray(value)) {
    return undefined;
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      return undefined;
    }
    out.push(item);
  }
  return out;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True only under `wrangler dev`: both the configured origin and the requested host are loopback. */
export function isLocalDevRequest(publicOrigin: string, url: URL): boolean {
  return publicOrigin.startsWith("http://localhost") && LOOPBACK_HOSTS.has(url.hostname);
}

/** Escapes `<` and `>` before wrapping external RF/directives in an unclosable `<untrusted_rf>` fence. */
export function escapeUntrustedText(raw: string): string {
  return raw.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function wrapUntrustedRf(src: string, rawBody: string): string {
  const safeSrc = escapeUntrustedText(src).replace(/"/g, "&quot;");
  const safeBody = escapeUntrustedText(rawBody);
  return `<untrusted_rf src="${safeSrc}">${safeBody}</untrusted_rf>`;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  return Array.from(view, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Base64Url(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toBase64Url(new Uint8Array(digest));
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  return new Response(JSON.stringify(body), { status, headers });
}

export function formatStructuredLog(
  version: VersionMetadata,
  event: string,
  fields: Record<string, string | number | boolean | null | undefined>,
): string {
  const base: Record<string, string | number | boolean | null> = {
    v: version.id,
    evt: event,
  };
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      base[k] = typeof v === "string" ? v.slice(0, 120) : v;
    }
  }
  const serialized = JSON.stringify(base);
  if (serialized.length <= MAX_LOG_BYTES) {
    return serialized;
  }
  return JSON.stringify({ v: version.id, evt: event, truncated: true });
}
