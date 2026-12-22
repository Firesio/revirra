/** Cloudflare Worker entrypoint: the gateway, the cached public snapshots and `SectorDO`. */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env, WorkerContext } from "./cf-types.ts";
import { handleGatewayRequest } from "./gateway.ts";
import { SectorDO } from "./sector/sector-do.ts";
import { readPublicSnapshot } from "./snapshot-route.ts";

export { SectorDO };

/** The only entrypoint with the edge cache enabled: nothing here depends on who is asking. */
export class PublicSnapshots extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    return readPublicSnapshot(new URL(request.url), this.env);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    return handleGatewayRequest(request, env, { fetchSnapshot: (req) => ctx.exports.PublicSnapshots.fetch(req) });
  },
};
