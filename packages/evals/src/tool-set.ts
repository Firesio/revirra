/** The tools a preset offers, exactly as the server publishes them. */

import { TOOL_PRESETS } from "@revirra/catalogue";
import { MCP_TOOLS } from "./game.ts";
import type { ToolSchema } from "./providers/types.ts";
import type { ToolPreset } from "./types.ts";

export function getToolSchemas(preset: ToolPreset): readonly ToolSchema[] {
  return TOOL_PRESETS[preset].flatMap((name) => MCP_TOOLS.filter((tool) => tool.name === name));
}
