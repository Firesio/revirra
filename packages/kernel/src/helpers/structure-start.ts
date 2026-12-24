/** How a structure begins, whoever or whatever put it there. */

import type { AgentUnit, StructureDesignSpec, StructureInstance } from "../types/index";

/** A shell on the cell of the chassis, with nothing done yet. */
export function newStructure(
  structureId: string,
  agent: AgentUnit,
  design: StructureDesignSpec,
): StructureInstance {
  return {
    structureId,
    template: design.id,
    ownerAgentId: agent.agentId,
    ownerNodeId: agent.nodeId,
    tier: 1,
    allowedNodes: [],
    ...(agent.gridTag ? { gridTag: agent.gridTag } : {}),
    h3Index: agent.h3Index,
    integrityPct: 100,
    status: "IN_PROGRESS",
    buildStagesTotal: design.buildStages,
    buildStagesDone: 0,
    buildProgressMin: 0,
    buildTotalMin: design.buildMinutes,
    materialCostPaid: { ...design.bom },
    locked: false,
    storedKwh: 0,
    storageInventory: {},
    activeBurnFuel: null,
    offshootProgressHours: 0,
  };
}
