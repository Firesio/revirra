/**
 * Localhost-only dev sector control routes (`/api/dev/sector/*`) for seeding baked chunks,
 * issuing `rvr_live_` PATs, advancing sub-ticks, injecting weather/directives, and inspecting state.
 * Always returns 404 unless `env.PUBLIC_ORIGIN.startsWith("http://localhost")`.
 */

import type { OAuthServer } from "./auth/oauth.ts";
import type { Env, JsonRecord } from "./cf-types.ts";
import { NODE_TOKEN_PREFIX } from "./mcp/handler.ts";
import { isRecord, jsonResponse, parseJson, readString } from "./util.ts";

function isLocalhostDev(env: Env): boolean {
  return env.PUBLIC_ORIGIN.startsWith("http://localhost");
}

interface IssuedUnit {
  unit_id: string;
  callsign: string;
  loadout: string;
  node_id: string;
  sponsor_id: string;
  sponsor_tag: string;
  hosting_mode: string;
  h3_index: string;
  token: string;
}

interface IssuedPlayerGroup {
  sponsor_id: string;
  sponsor_tag: string;
  node_id: string;
  dev_sponsor_header: string;
  node_token: string;
  units: Omit<IssuedUnit, "sponsor_id" | "sponsor_tag" | "node_id">[];
}

async function buildIssuedManifest(
  rawUnits: unknown,
  oauth: OAuthServer,
): Promise<{ units: IssuedUnit[]; players: IssuedPlayerGroup[] }> {
  const units: IssuedUnit[] = [];
  const groups = new Map<string, IssuedPlayerGroup>();
  if (!Array.isArray(rawUnits)) return { units, players: [] };
  for (const item of rawUnits) {
    if (!isRecord(item)) continue;
    const unitId = readString(item, "unit_id");
    if (!unitId) continue;
    const nodeId = readString(item, "node_id") ?? "dev-sponsor";
    const sponsorId = readString(item, "sponsor_id") ?? nodeId;
    const sponsorTag = readString(item, "sponsor_tag") ?? `Operator ${sponsorId}`;
    const callsign = readString(item, "callsign") ?? unitId;
    const loadout = readString(item, "loadout") ?? "SURVEYOR";
    const hostingMode = readString(item, "hosting_mode") ?? "house";
    const h3Index = readString(item, "h3_index") ?? "";
    const token = await oauth.issuePersonalAccessToken(sponsorId, unitId);
    units.push({ unit_id: unitId, callsign, loadout, node_id: nodeId, sponsor_id: sponsorId, sponsor_tag: sponsorTag, hosting_mode: hostingMode, h3_index: h3Index, token });
    let group = groups.get(nodeId);
    if (!group) {
      const nodeToken = await oauth.issuePersonalAccessToken(sponsorId, `${NODE_TOKEN_PREFIX}${nodeId}`);
      group = { sponsor_id: sponsorId, sponsor_tag: sponsorTag, node_id: nodeId, dev_sponsor_header: sponsorId, node_token: nodeToken, units: [] };
      groups.set(nodeId, group);
    }
    group.units.push({ unit_id: unitId, callsign, loadout, hosting_mode: hostingMode, h3_index: h3Index, token });
  }
  return { units, players: Array.from(groups.values()) };
}

async function handleDevInit(request: Request, env: Env, oauth: OAuthServer): Promise<Response> {
  const rawText = await request.text();
  const parsed = parseJson(rawText);
  if (!isRecord(parsed)) return jsonResponse({ error: "invalid_json" }, 400);
  const sectorId = readString(parsed, "sector_id") ?? env.DEFAULT_SECTOR_ID;
  const res = await env.SECTOR_DO.getByName(sectorId).fetch(
    new Request("https://sector.internal/rpc/dev-init", { method: "POST", headers: { "content-type": "application/json" }, body: rawText }),
  );
  if (!res.ok) return res;
  const body = parseJson(await res.text());
  const manifest = await buildIssuedManifest(isRecord(body) ? body["units"] : [], oauth);
  const pacing = isRecord(body) ? (readString(body, "pacing") ?? null) : null;
  return jsonResponse({ ok: true, sector_id: sectorId, pacing, mcp_url: `${env.PUBLIC_ORIGIN}/mcp`, sponsor_api_base: `${env.PUBLIC_ORIGIN}/api/sponsor`, units: manifest.units, players: manifest.players });
}

async function handleDevSandbox(request: Request, env: Env, oauth: OAuthServer, defaultSector: string): Promise<Response> {
  const rawText = await request.text();
  const parsed = parseJson(rawText);
  const sectorId = (isRecord(parsed) ? readString(parsed, "sector_id") : undefined) ?? defaultSector;
  const res = await env.SECTOR_DO.getByName(sectorId).fetch(
    new Request("https://sector.internal/rpc/dev-sandbox", { method: "POST", headers: { "content-type": "application/json" }, body: rawText || "{}" }),
  );
  if (!res.ok) return res;
  const body = parseJson(await res.text());
  const manifest = await buildIssuedManifest(isRecord(body) ? body["units"] : [], oauth);
  const pacing = isRecord(body) ? (readString(body, "pacing") ?? null) : null;
  return jsonResponse({ ok: true, sector_id: sectorId, pacing, mcp_url: `${env.PUBLIC_ORIGIN}/mcp`, sponsor_api_base: `${env.PUBLIC_ORIGIN}/api/sponsor`, units: manifest.units, players: manifest.players });
}

async function handleDevSandboxSpawn(request: Request, env: Env, oauth: OAuthServer, sectorId: string): Promise<Response> {
  const parsed = parseJson(await request.text());
  const payload: JsonRecord = isRecord(parsed) ? { ...parsed, kind: "deploy" } : { kind: "deploy" };
  const sponsorId = readString(payload, "sponsor_id") ?? "mars-trust";
  const res = await env.SECTOR_DO.getByName(sectorId).fetch(
    new Request("https://sector.internal/rpc/dev-event", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
  );
  if (!res.ok) return res;
  const body = parseJson(await res.text());
  const unitId = isRecord(body) ? readString(body, "unit_id") : undefined;
  const nodeId = (isRecord(body) ? readString(body, "node_id") : undefined) || sponsorId;
  if (!unitId) return jsonResponse(isRecord(body) ? body : { ok: true }, res.status);
  const token = await oauth.issuePersonalAccessToken(sponsorId, unitId);
  const nodeToken = await oauth.issuePersonalAccessToken(sponsorId, `${NODE_TOKEN_PREFIX}${nodeId}`);
  return jsonResponse({ ok: true, unit_id: unitId, callsign: isRecord(body) ? readString(body, "callsign") : unitId, node_id: nodeId, sponsor_id: sponsorId, token, node_token: nodeToken, mcp_url: `${env.PUBLIC_ORIGIN}/mcp` });
}

export async function handleDevSectorRoute(request: Request, url: URL, env: Env, oauth: OAuthServer): Promise<Response> {
  if (!isLocalhostDev(env)) return jsonResponse({ error: "not_found" }, 404);
  const sectorId = url.searchParams.get("sector") ?? env.DEFAULT_SECTOR_ID;
  if (url.pathname === "/api/dev/sector/init" && request.method === "POST") return handleDevInit(request, env, oauth);
  if (url.pathname === "/api/dev/sector/sandbox" && request.method === "POST") return handleDevSandbox(request, env, oauth, sectorId);
  if (url.pathname === "/api/dev/sector/sandbox/spawn" && request.method === "POST") return handleDevSandboxSpawn(request, env, oauth, sectorId);
  if (url.pathname === "/api/dev/sector/pacing" && request.method === "POST") {
    const parsed = parseJson(await request.text());
    const mode = isRecord(parsed) ? readString(parsed, "mode") : undefined;
    return env.SECTOR_DO.getByName(sectorId).fetch(
      new Request("https://sector.internal/rpc/dev-event", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "set_pacing", mode }) }),
    );
  }
  if (url.pathname === "/api/dev/sector/advance" && request.method === "POST") return env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/rpc/dev-advance", { method: "POST", headers: { "content-type": "application/json" }, body: await request.text() }));
  if (url.pathname === "/api/dev/sector/event" && request.method === "POST") return env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/rpc/dev-event", { method: "POST", headers: { "content-type": "application/json" }, body: await request.text() }));
  if (url.pathname === "/api/dev/sector/inspect" && request.method === "GET") return env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/rpc/dev-inspect"));
  return jsonResponse({ error: "not_found" }, 404);
}
