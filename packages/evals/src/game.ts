/**
 * The only door to the live game: the harness drives the server's own world wrapper, argument
 * check, briefing and tool list, so a model here reads and does exactly what a connected one does.
 */

export { MCP_TOOLS } from "../../../apps/web/server/mcp/catalog-tools.ts";
export { findArgumentFault } from "../../../apps/web/server/mcp/check-arguments.ts";
export { formatDeltaBlock } from "../../../apps/web/server/mcp/telemetry-block.ts";
export { MCP_INITIALIZE_INSTRUCTIONS } from "../../../apps/web/server/mcp/instructions.ts";
export type { McpToolDefinition } from "../../../apps/web/server/mcp/types.ts";
export { siteOf } from "../../../apps/web/server/world/earth-grid.ts";
export { WorldKernel } from "../../../apps/web/server/world/world-kernel.ts";
