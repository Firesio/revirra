import { deductBomMaterials } from "../guards/bom-and-power";
import { PLATE_STEEL_KG, makeRoomForPlate, normalizePlateText } from "../helpers/plate-store";
import { addMaterial, allocateId, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type {
  AgentUnit,
  DomainEvent,
  InscribeInput,
  InscribedPlate,
  MovePlateInput,
  PlateHolder,
  WorldState,
} from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

/** Half of the steel is lost to the cutting. */
const BROKEN_PLATE_STEEL_KG = 1;

/** The guard pipeline ran again when this task started; only the world since then can differ. */
export function completeInscribe(
  state: WorldState,
  agent: AgentUnit,
  input: InscribeInput,
  events: DomainEvent[],
): TaskReport {
  const parent = input.copyOf ? state.plates[input.copyOf] : undefined;
  const text = normalizePlateText(input.text ?? "") || parent?.text;
  if (!text) {
    return undone("the plate to copy is gone");
  }
  deductBomMaterials(state, agent, { scrap_steel: PLATE_STEEL_KG });
  makeRoomForPlate(state, agent.nodeId);
  const plate = newPlate(state, agent, text, parent);
  state.plates[plate.plateId] = plate;
  tallyPlate(state, plate, parent);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "PLATE_INSCRIBED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} inscribed plate ${plate.plateId}${parent ? ` after ${parent.plateId}` : ""}`,
    data: { plateId: plate.plateId, generation: plate.generation },
  });
  return done(`plate ${plate.plateId} is in the rack${parent ? `, copied after ${parent.plateId}` : ""}`);
}

function newPlate(state: WorldState, agent: AgentUnit, text: string, parent: InscribedPlate | undefined): InscribedPlate {
  return {
    plateId: `plt_${allocateId(state, "n").slice(2)}`,
    text,
    makerAgentId: agent.agentId,
    makerCallsign: agent.callsign,
    makerNodeId: agent.nodeId,
    ...(parent ? { parentPlateId: parent.plateId } : {}),
    generation: parent ? parent.generation + 1 : 0,
    createdAtEpochMin: state.clock.epochMin,
    integrityPct: 100,
    holder: { kind: "unit", unitId: agent.agentId },
  };
}

function tallyPlate(state: WorldState, plate: InscribedPlate, parent: InscribedPlate | undefined): void {
  state.plateTally.inscribed += 1;
  if (!parent) {
    return;
  }
  if (parent.text === plate.text) {
    state.plateTally.copies += 1;
  } else {
    state.plateTally.editedCopies += 1;
  }
  if (parent.makerNodeId !== plate.makerNodeId) {
    state.plateTally.crossNodeCopies += 1;
  }
}

export function completeMovePlate(
  state: WorldState,
  agent: AgentUnit,
  input: MovePlateInput,
  events: DomainEvent[],
): TaskReport {
  const plate = state.plates[input.plateId];
  if (!plate) {
    return undone(`plate ${input.plateId} is gone`);
  }
  if (input.op === "break") {
    delete state.plates[plate.plateId];
    addMaterial(agent.inventory, "scrap_steel", BROKEN_PLATE_STEEL_KG);
  } else {
    plate.holder = nextHolder(agent, input);
  }
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "PLATE_MOVED",
    agentId: agent.agentId,
    ...(input.op === "give" && input.targetId ? { targetAgentId: input.targetId } : {}),
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${describeMove(state, agent, input)} plate ${plate.plateId}`,
    data: { plateId: plate.plateId, op: input.op },
  });
  return done(`plate ${plate.plateId} ${describeMove(state, agent, input)}${input.op === "break" ? `, ${String(BROKEN_PLATE_STEEL_KG)} kg scrap_steel saved` : ""}`);
}

function nextHolder(agent: AgentUnit, input: MovePlateInput): PlateHolder {
  if (input.op === "give" && input.targetId) {
    return { kind: "unit", unitId: input.targetId };
  }
  if (input.op === "put") {
    return input.targetId
      ? { kind: "structure", structureId: input.targetId }
      : { kind: "ground", h3Index: agent.h3Index };
  }
  return { kind: "unit", unitId: agent.agentId };
}

function describeMove(state: WorldState, agent: AgentUnit, input: MovePlateInput): string {
  switch (input.op) {
    case "take":
      return "took";
    case "break":
      return "broke up";
    case "give":
      return `handed ${state.agents[input.targetId ?? agent.agentId]?.callsign ?? "a peer"}`;
    case "put":
      return input.targetId ? `stored in ${input.targetId}` : "set down";
  }
}
