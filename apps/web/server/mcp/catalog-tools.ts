/** Zero-tell tool list: node tools, the hardware tools of the catalogue and `await_telemetry`. */

import { SKILLS } from "@revirra/catalogue";
import type { JsonRecord } from "../util.ts";
import { NODE_TOOLS } from "./node-tools.ts";
import type { McpToolDefinition } from "./types.ts";

export const MAX_DIAG_NOTE_CHARS = 180;
/** Just under the minute after which common clients give up on a call. */
export const MAX_AWAIT_TELEMETRY_S = 50;

/** Unknown arguments are refused by `check-arguments.ts`, with the known ones named, so no schema repeats it.
 * Explained once in the connection instructions instead of on every tool. */
const UNIT_ID_PROP: JsonRecord = { type: "string" };
const DIAG_NOTE_PROP: JsonRecord = { type: "string", maxLength: MAX_DIAG_NOTE_CHARS };

function toolSchema(properties: JsonRecord, required?: readonly string[]): JsonRecord {
  return {
    type: "object",
    properties: { ...properties, unit_id: UNIT_ID_PROP, diag_note: DIAG_NOTE_PROP },
    ...(required && required.length > 0 ? { required: [...required] } : {}),
  };
}

/** Hardware tools are authored once in `packages/catalogue`. */
const CATALOGUE_TOOLS: readonly {
  name: string;
  description: string;
  parameters: { properties: JsonRecord; required?: readonly string[] };
}[] = SKILLS;

const AWAIT_TELEMETRY_TOOL: McpToolDefinition = {
  name: "await_telemetry",
  description: "Hold the uplink open until this chassis reports something new (finished work, radio, an alarm) or the time runs out, then return what changed. A quiet answer says when the current work ends: one call then beats many before.",
  inputSchema: {
    type: "object",
    properties: { max_wait_s: { type: "integer", minimum: 1, maximum: MAX_AWAIT_TELEMETRY_S }, unit_id: UNIT_ID_PROP },
    additionalProperties: false,
  },
};

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  ...NODE_TOOLS,
  ...CATALOGUE_TOOLS.map((skill) => ({
    name: skill.name,
    description: skill.description,
    inputSchema: toolSchema(skill.parameters.properties, skill.parameters.required),
  })),
  AWAIT_TELEMETRY_TOOL,
];
