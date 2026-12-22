/** Cloudflare Worker entrypoint: the gateway, the daily cleanup, public snapshots and `WorldDO`. */

import { WorkerEntrypoint } from "cloudflare:workers";
import { purgeDeadGrants } from "../server/auth/provider.ts";
import { handleGatewayRequest } from "../server/gateway.ts";
import { WorldDO } from "../server/world/world-do.ts";
import { readPublicSnapshot } from "../server/snapshot-route.ts";

export { WorldDO };

/**
 * `vite dev` has no prerendered pages, so there the Worker renders them. The production build
 * drops this branch: pages are static assets and the React Router build stays out of the Worker.
 */
const devPages = import.meta.env.DEV
  ? async (request: Request): Promise<Response> => {
      const { createRequestHandler } = await import("react-router");
      return createRequestHandler(() => import("virtual:react-router/server-build"), "development")(request);
    }
  : undefined;

/** The only entrypoint with the edge cache enabled: nothing here depends on who is asking. */
export class PublicSnapshots extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    return readPublicSnapshot(new URL(request.url), this.env);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleGatewayRequest(request, env, { ctx, fetchSnapshot: (req) => ctx.exports.PublicSnapshots.fetch(req), fetchPage: devPages });
  },
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await purgeDeadGrants(env);
  },
} satisfies ExportedHandler<Env>;
