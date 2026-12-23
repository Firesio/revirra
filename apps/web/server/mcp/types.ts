/** Shapes shared by the MCP endpoint and the world it drives. */

import type { DeployRequest } from "@revirra/contract";
import type { HardwareCommand } from "../world/world-orders.ts";
import type { JsonRecord } from "../util.ts";
import type { ChassisBriefing } from "../world/world-types.ts";

export interface McpTelemetryDelta {
  telemetry: string;
  rf_messages: { src: string; body: string }[];
  /** Requests from the chassis' own operator: never mixed with what strangers radioed. */
  operator_packets?: { id: string; from: string; body: string }[];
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

export interface McpReply {
  ok: boolean;
  result: string;
  delta: McpTelemetryDelta;
  unitId: string | undefined;
}

type DeployAnswer = { ok: true; unit_id: string; h3_index: string; place: string; surroundings: string } | { ok: false; error: string };

/** What `WorldDO` offers the endpoint. Every call is scoped to the signed-in sponsor; the world enforces chassis ownership. */
export interface McpWorldBridge {
  node(sponsorId: string): Promise<NodeBriefing | null>;
  deploy(sponsorId: string, request: DeployRequest): Promise<DeployAnswer>;
  execute(sponsorId: string, command: HardwareCommand): Promise<McpReply>;
  awaitTelemetry(sponsorId: string, unitId: string | undefined, maxWaitS: number): Promise<McpReply>;
}
