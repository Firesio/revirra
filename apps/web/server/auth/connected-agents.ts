/** The MCP clients a sponsor has approved, and how to cut one off. */

import type { AgentsReply } from "@revirra/contract";
import * as z from "zod/mini";
import { oauthApi } from "./provider.ts";

const MAX_LISTED = 50;
/** What consent stores beside a grant, so the list needs no client lookup. */
const grantMetadata = z.object({ clientName: z.string() });

export async function listConnectedAgents(env: Env, sponsorId: string): Promise<AgentsReply["agents"]> {
  const { items } = await oauthApi(env).listUserGrants(sponsorId, { limit: MAX_LISTED });
  return items
    // A grant without an expiry is an approval whose code was never exchanged.
    .filter((grant) => grant.expiresAt !== undefined)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((grant) => {
      const metadata = z.safeParse(grantMetadata, grant.metadata);
      return { connection_id: grant.id, client_name: metadata.success ? metadata.data.clientName : "MCP Client", connected_at_ms: grant.createdAt * 1000 };
    });
}

/** Returns false when the connection does not exist or belongs to another sponsor. */
export async function disconnectAgent(env: Env, sponsorId: string, grantId: string): Promise<boolean> {
  if ((await env.OAUTH_KV.get(`grant:${sponsorId}:${grantId}`)) === null) return false;
  await oauthApi(env).revokeGrant(grantId, sponsorId);
  return true;
}
