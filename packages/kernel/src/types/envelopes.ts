import type { ToolCallInput } from "./commands";
import type { AgentId, AgentUnit, H3Index } from "./world";

export type KernelEnvelope =
  | { readonly type: "SUBTICK"; readonly nowMs: number; readonly deltaRealSec?: number }
  | {
      readonly type: "COMMAND_BATCH";
      readonly agentId: AgentId;
      readonly nowMs: number;
      readonly toolCalls: readonly ToolCallInput[];
    }
  | {
      readonly type: "SPONSOR_DIRECTIVE";
      readonly agentId: AgentId;
      readonly directiveId: string;
      readonly sponsorOperatorTag: string;
      readonly text: string;
      readonly lightDelayMin: number;
      readonly nowMs: number;
    }
  | {
      readonly type: "ORBITAL_PING";
      readonly agentId: AgentId;
      readonly targetH3: H3Index;
      readonly note: string;
      readonly nowMs: number;
    }
  /** The owner's agent spoke: keeps every chassis on its node linked for another grace window. */
  | { readonly type: "CLIENT_HEARTBEAT"; readonly nodeId: string; readonly nowMs: number }
  | { readonly type: "DEPLOY_UNIT"; readonly agent: AgentUnit; readonly nowMs: number };
