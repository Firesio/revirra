/** The MCP clients a sponsor has approved, how to cut one off, and removal of dead OAuth rows. */

import type { D1DatabaseLike } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";

const DAY_MS = 86_400_000;
/** A registration nobody has a live connection for is dropped after this long. */
const IDLE_CLIENT_MS = 90 * DAY_MS;

export interface ConnectedAgent {
  connection_id: string;
  client_name: string;
  connected_at_ms: number;
}

export async function listConnectedAgents(db: D1DatabaseLike, sponsorId: string, nowMs: number): Promise<ConnectedAgent[]> {
  const { results } = await db
    .prepare(
      `SELECT g.grant_id, g.created_at_ms, c.client_name FROM oauth_grants g JOIN oauth_clients c ON c.client_id = g.client_id
       WHERE g.sponsor_id = ? AND g.revoked_at_ms IS NULL
         AND EXISTS (SELECT 1 FROM oauth_refresh_tokens r WHERE r.grant_id = g.grant_id AND r.used_at_ms IS NULL AND r.expires_at_ms > ?)
       ORDER BY g.created_at_ms DESC LIMIT 50`,
    )
    .bind(sponsorId, nowMs)
    .all();
  return results.map((r) => ({
    connection_id: readString(r, "grant_id") ?? "",
    client_name: readString(r, "client_name") ?? "MCP Client",
    connected_at_ms: readNumber(r, "created_at_ms") ?? 0,
  }));
}

export async function revokeGrant(db: D1DatabaseLike, grantId: string, nowMs: number): Promise<void> {
  await db.batch([
    db.prepare("UPDATE oauth_grants SET revoked_at_ms = ? WHERE grant_id = ?").bind(nowMs, grantId),
    db.prepare("UPDATE oauth_refresh_tokens SET revoked_at_ms = ? WHERE grant_id = ?").bind(nowMs, grantId),
    db.prepare("UPDATE access_tokens SET revoked_at_ms = ? WHERE grant_id = ?").bind(nowMs, grantId),
  ]);
}

/** Returns false when the connection does not exist or belongs to another sponsor. */
export async function disconnectAgent(db: D1DatabaseLike, sponsorId: string, grantId: string, nowMs: number): Promise<boolean> {
  const row = await db.prepare("SELECT grant_id FROM oauth_grants WHERE grant_id = ? AND sponsor_id = ?").bind(grantId, sponsorId).first();
  if (!row) return false;
  await revokeGrant(db, grantId, nowMs);
  return true;
}

/** Runs when a sponsor approves a new client, which is rare enough to need no schedule. */
export async function purgeDeadOAuthRows(db: D1DatabaseLike, nowMs: number): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM oauth_codes WHERE expires_at_ms < ?").bind(nowMs - DAY_MS),
    db.prepare("DELETE FROM access_tokens WHERE expires_at_ms < ?").bind(nowMs),
    db.prepare("DELETE FROM oauth_refresh_tokens WHERE expires_at_ms < ?").bind(nowMs),
    db
      .prepare("DELETE FROM oauth_grants WHERE created_at_ms < ? AND NOT EXISTS (SELECT 1 FROM oauth_refresh_tokens r WHERE r.grant_id = oauth_grants.grant_id)")
      .bind(nowMs - DAY_MS),
    db
      .prepare("DELETE FROM oauth_clients WHERE created_at_ms < ? AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = oauth_clients.client_id)")
      .bind(nowMs - IDLE_CLIENT_MS),
  ]);
}
