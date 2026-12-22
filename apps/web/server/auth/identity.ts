/** Who is the Sponsor behind a browser request? Only the signed session cookie says. */

import type { Env } from "../cf-types.ts";
import { isLocalDevRequest } from "../util.ts";
import { readSession, type Sponsor } from "./session.ts";

/** `wrangler dev` needs no secret setup: loopback requests fall back to a fixed signing key. */
const LOOPBACK_SESSION_SECRET = "revirra-loopback-dev-session";

export function sessionSecret(env: Env, url: URL): string | undefined {
  return env.SESSION_SECRET ?? (isLocalDevRequest(env.PUBLIC_ORIGIN, url) ? LOOPBACK_SESSION_SECRET : undefined);
}

export async function resolveSponsor(request: Request, url: URL, env: Env, nowMs: number): Promise<Sponsor | null> {
  return readSession(request, sessionSecret(env, url), nowMs);
}
