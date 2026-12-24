/** The pod of a new chassis stays where it came down, and the panels of its shell go on making a little current. */

import type { AgentUnit, CatalogueData, StructureInstance, WorldState } from "../types/index";
import { newStructure } from "./structure-start";
import { allocateId, markDirtyStructure } from "./state-utils";
import { leaveTrace } from "./traces";

export function leavePodShell(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): void {
  const design = Object.values(catalogue.designs).find((d) => d.comesWithPod);
  if (!design || !state.cells[unit.h3Index]) return;
  const shell: StructureInstance = {
    ...newStructure(allocateId(state, "str"), unit, design), status: "OPERATIONAL",
    buildStagesDone: design.buildStages, buildProgressMin: design.buildMinutes,
    storageInventory: { ...design.arrivesWith },
  };
  state.structures[shell.structureId] = shell;
  markDirtyStructure(state, shell.structureId);
  leaveTrace(state, unit, `came down in ${shell.template} ${shell.structureId}`);
}
