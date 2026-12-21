/** Cloudflare Worker entrypoint exporting `fetch`, `queue`, and `SectorDO`. */

import type { Env, QueueBatch, WakeQueuePayload } from "./cf-types.ts";
import { handleGatewayRequest } from "./gateway.ts";
import { handleWakeQueueBatch } from "./runner/queue-consumer.ts";
import { SectorDO } from "./sector/sector-do.ts";

export { SectorDO };
export { handleGatewayRequest } from "./gateway.ts";
export { handleWakeQueueBatch } from "./runner/queue-consumer.ts";
export { OAuthServer } from "./auth/oauth.ts";
export { handleMcpRequest, MCP_HARDWARE_TOOLS } from "./mcp/handler.ts";
export { ArchiveRepository } from "./db/repository.ts";
export { RealSectorKernelAdapter } from "./sector/real-kernel-adapter.ts";
export { loadSectorCellsFromR2, loadBakedChunkFromR2, bakedChunkR2Key } from "./sector/chunk-loader.ts";
export type { Env, WakeQueuePayload } from "./cf-types.ts";
export type { SectorKernelPort, SectorWorldSnapshot, SectorStepOutput } from "./sector/kernel-port.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleGatewayRequest(request, env);
  },

  async queue(batch: QueueBatch<WakeQueuePayload>, env: Env): Promise<void> {
    await handleWakeQueueBatch(batch, env);
  },
};
