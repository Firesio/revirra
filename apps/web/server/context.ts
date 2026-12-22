/** What every route of the gateway gets besides the bindings. */

import type { Context } from "hono";
import type { GitHubDeps } from "./auth/github.ts";

export interface GatewayDeps {
  /** What the Worker was called with; the OAuth endpoints are handed it. */
  ctx?: ExecutionContext;
  log?: (line: string) => void;
  now?: () => number;
  /** Outbound calls to GitHub during sign-in. */
  fetchImpl?: GitHubDeps["fetchImpl"];
  /** The cached entrypoint for `/cdn/*`; without one the snapshot is read directly. */
  fetchSnapshot?: (request: Request) => Promise<Response>;
  /** Answers a path that is no API route; without one the static assets do. */
  fetchPage?: (request: Request) => Promise<Response>;
}

export type GatewayEnv = { Bindings: Env & { DEPS: GatewayDeps }; Variables: { sponsorId: string } };
export type GatewayContext = Context<GatewayEnv>;

export const nowOf = (c: GatewayContext): number => (c.env.DEPS.now ?? Date.now)();
