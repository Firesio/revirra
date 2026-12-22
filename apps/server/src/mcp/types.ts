/** Shapes shared by the MCP endpoint and the world it drives. */

import type { JsonRecord } from "../cf-types.ts";
import type { ChassisBriefing } from "../world/world-types.ts";

export interface McpTelemetryDelta {
  telemetry: string;
  rf_messages: { src: string; body: string }[];
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonRecord;
}

export interface NodeBriefing {
  node_id: string;
  max_units: number;
  units: ChassisBriefing[];
}

export interface McpCommand {
  unitId: string | undefined;
  toolName: string;
  args: JsonRecord;
  diagNote: string | undefined;
}

export interface McpReply {
  ok: boolean;
  result: string;
  delta: McpTelemetryDelta;
  unitId: string | undefined;
}

/** Every call is scoped to the signed-in sponsor; the world enforces chassis ownership. */
export interface McpWorldBridge {
  node(sponsorId: string): Promise<NodeBriefing | null>;
  deploy(sponsorId: string, args: JsonRecord): Promise<{ ok: true; unitId: string; h3Index: string; place: string; surroundings: string } | { ok: false; error: string }>;
  execute(sponsorId: string, command: McpCommand): Promise<McpReply>;
  awaitTelemetry(sponsorId: string, unitId: string | undefined, maxWaitS: number): Promise<McpReply>;
}
