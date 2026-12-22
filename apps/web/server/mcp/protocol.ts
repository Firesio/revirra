/**
 * Which MCP revision a request speaks. `2026-07-28` is stateless: every request names its
 * version in `_meta` and mirrors method and name in headers. Older clients open with
 * `initialize` and are answered in the shape they expect.
 */

import type { JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, readString } from "../util.ts";

export const STATELESS_VERSION = "2026-07-28";
const HANDSHAKE_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const LATEST_HANDSHAKE_VERSION = HANDSHAKE_VERSIONS[0];
export const SUPPORTED_VERSIONS: readonly string[] = [STATELESS_VERSION, ...HANDSHAKE_VERSIONS];

const META_VERSION = "io.modelcontextprotocol/protocolVersion";
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

export type McpEra = "stateless" | "handshake";

export function rpcError(id: unknown, code: number, message: string, status = 200, data?: JsonRecord): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } }, status);
}

function decodeHeader(raw: string | null): string | null {
  const encoded = raw === null ? null : /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(raw);
  if (!encoded) return raw;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(encoded[1] ?? ""), (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

function checkMirroredHeaders(headers: Headers, method: string, params: JsonRecord): string | null {
  if (headers.get("mcp-method") !== method) return "Mcp-Method header must match the request method";
  const isNamed = method === "tools/call" || method === "prompts/get";
  return isNamed && decodeHeader(headers.get("mcp-name")) !== readString(params, "name") ? "Mcp-Name header must match params.name" : null;
}

/** Returns the era of the request, or the error response it deserves. */
export function negotiateEra(request: Request, id: unknown, method: string, params: JsonRecord): McpEra | Response {
  const header = request.headers.get("mcp-protocol-version");
  const meta = isRecord(params["_meta"]) ? readString(params["_meta"], META_VERSION) : undefined;
  const requested = meta ?? header;
  if (requested !== null && !SUPPORTED_VERSIONS.includes(requested) && method !== "initialize") {
    return rpcError(id, UNSUPPORTED_VERSION, "unsupported protocol version", 400, { supported: SUPPORTED_VERSIONS, requested });
  }
  if (meta === undefined && header !== STATELESS_VERSION) return "handshake";
  if (meta !== header) return rpcError(id, HEADER_MISMATCH, "MCP-Protocol-Version header must match _meta", 400);
  if (meta !== STATELESS_VERSION) return "handshake";
  const mismatch = checkMirroredHeaders(request.headers, method, params);
  return mismatch ? rpcError(id, HEADER_MISMATCH, mismatch, 400) : "stateless";
}

export function negotiateHandshakeVersion(params: JsonRecord): string {
  return HANDSHAKE_VERSIONS.find((v) => v === readString(params, "protocolVersion")) ?? LATEST_HANDSHAKE_VERSION;
}
