/**
 * The only door to the live game: the harness drives the server's own world wrapper, argument
 * check, briefing and tool list, so a model here reads and does exactly what a connected one does.
 */

export { MCP_TOOLS } from "../../../apps/server/src/mcp/catalog-tools.ts";
export { findArgumentFault } from "../../../apps/server/src/mcp/check-arguments.ts";
export { formatDeltaBlock } from "../../../apps/server/src/mcp/handler.ts";
export { MCP_INITIALIZE_INSTRUCTIONS } from "../../../apps/server/src/mcp/instructions.ts";
export type { McpToolDefinition } from "../../../apps/server/src/mcp/types.ts";
export { cellsWithin, siteOf } from "../../../apps/server/src/world/earth-grid.ts";
export { WorldKernel } from "../../../apps/server/src/world/world-kernel.ts";
