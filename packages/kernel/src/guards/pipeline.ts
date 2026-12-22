import type {
  AgentUnit,
  CatalogueData,
  DiegeticFault,
  ExecutionClass,
  SubsystemId,
  ToolCallInput,
  ToolName,
  WorldState,
} from "../types/index";

export interface ToolMeta {
  readonly executionClass: ExecutionClass;
  readonly subsystem: SubsystemId | null;
}

const TOOL_META_TABLE: Readonly<Record<ToolName, ToolMeta>> = {
  nvram_log: { executionClass: 0, subsystem: null },
  standing_order: { executionClass: 0, subsystem: null },
  ack_directive: { executionClass: 0, subsystem: null },
  abort: { executionClass: 0, subsystem: null },
  configure: { executionClass: 0, subsystem: "radio" },
  transmit: { executionClass: 1, subsystem: "radio" },
  listen: { executionClass: 1, subsystem: "radio" },
  survey: { executionClass: 1, subsystem: "sensors" },
  inspect: { executionClass: 1, subsystem: "sensors" },
  navigate: { executionClass: 2, subsystem: "drive" },
  lift: { executionClass: 2, subsystem: "drive" },
  extract: { executionClass: 2, subsystem: "manipulator" },
  scavenge: { executionClass: 2, subsystem: "manipulator" },
  cargo: { executionClass: 2, subsystem: "manipulator" },
  build: { executionClass: 2, subsystem: "manipulator" },
  dismantle: { executionClass: 2, subsystem: "manipulator" },
  service: { executionClass: 2, subsystem: "manipulator" },
  give: { executionClass: 2, subsystem: "manipulator" },
  standby: { executionClass: 2, subsystem: "power" },
  engage: { executionClass: 2, subsystem: "manipulator" },
  inscribe: { executionClass: 2, subsystem: "manipulator" },
  move_plate: { executionClass: 2, subsystem: "manipulator" },
};

export function getToolMeta(tool: ToolName): ToolMeta {
  return TOOL_META_TABLE[tool];
}

export interface GuardContext {
  readonly state: WorldState;
  readonly agent: AgentUnit;
  readonly command: ToolCallInput;
  readonly catalogue: CatalogueData;
  readonly meta: ToolMeta;
}

export type CommandGuard = (ctx: GuardContext) => DiegeticFault | null;

export function runGuardPipeline(
  ctx: GuardContext,
  guards: readonly CommandGuard[],
): DiegeticFault | null {
  for (const guard of guards) {
    const fault = guard(ctx);
    if (fault !== null) {
      return fault;
    }
  }
  return null;
}
