/** Cloudflare Worker entrypoint exporting `fetch` and `SectorDO`. */

import type { Env } from "./cf-types.ts";
import { handleGatewayRequest } from "./gateway.ts";
import { SectorDO } from "./sector/sector-do.ts";

export { SectorDO };
export { handleGatewayRequest } from "./gateway.ts";
export { OAuthServer } from "./auth/oauth.ts";
export { handleMcpRequest } from "./mcp/handler.ts";
export { MCP_TOOLS } from "./mcp/catalog-tools.ts";
export { ArchiveRepository } from "./db/repository.ts";
export { SectorKernel } from "./sector/kernel-adapter.ts";
export { loadSectorCellsFromR2, loadBakedChunkFromR2, bakedChunkR2Key } from "./sector/chunk-loader.ts";
export type { Env } from "./cf-types.ts";
export type { SectorEffects } from "./sector/sector-types.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleGatewayRequest(request, env);
  },
};
