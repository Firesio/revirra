/** Who is the Sponsor behind a browser request? Only the signed session cookie says. */

import { nowOf, type GatewayContext } from "../context.ts";
import { isLocalDevRequest } from "../util.ts";
import { readSession, type Sponsor } from "./session.ts";

/** `wrangler dev` needs no secret setup: loopback requests fall back to a fixed signing key. */
const LOOPBACK_SESSION_SECRET = "revirra-loopback-dev-session";

export function sessionSecret(c: GatewayContext): string | undefined {
  return c.env.SESSION_SECRET ?? (isLocalDevRequest(c.env.PUBLIC_ORIGIN, new URL(c.req.url)) ? LOOPBACK_SESSION_SECRET : undefined);
}

export async function resolveSponsor(c: GatewayContext): Promise<Sponsor | null> {
  const secret = sessionSecret(c);
  return secret ? readSession(c, secret, nowOf(c)) : null;
}
