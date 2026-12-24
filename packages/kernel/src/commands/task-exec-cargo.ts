import { findStore } from "../guards/load-guard";
import { describeRack, formatAmount, formatLoad, rackRoom, storeRoomKg } from "../helpers/cargo-rack";
import { addMaterial, emitEvent, getMaterialQty, markDirtyAgent, markDirtyCell, markDirtyStructure, removeMaterial } from "../helpers/state-utils";
import { lastToSetDown, leaveTrace } from "../helpers/traces";
import { ALL_MATERIALS } from "../types/index";
import type {
  AgentUnit,
  CargoInput,
  CatalogueData,
  DomainEvent,
  GiveInput,
  HexCell,
  MaterialId,
  MaterialRecord,
  StructureInstance,
  WorldState,
} from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

const TRACE_WORDS = { pickup: "picked up", withdraw: "took", drop: "set down", deposit: "stored" } as const;
const DONE_WORDS = { pickup: "picked up", withdraw: "taken out", drop: "set down", deposit: "stored" } as const;

const isLoadingOp = (op: CargoInput["op"]): boolean => op === "pickup" || op === "withdraw";

export function completeCargo(state: WorldState, agent: AgentUnit, input: CargoInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const cell = state.cells[agent.h3Index];
  const { op } = input;
  if (!cell || (op !== "pickup" && op !== "withdraw" && op !== "drop" && op !== "deposit")) {
    return undone("no cargo to move here");
  }
  const store = op === "deposit" || op === "withdraw" ? findStore(state, agent, input.targetId) : undefined;
  const isLoading = isLoadingOp(op);
  const other = store?.storageInventory ?? cell.groundItems;
  const moved: MaterialRecord = {};
  for (const material of input.item === "all" ? ALL_MATERIALS : [input.item]) {
    const room = isLoading ? rackRoom(agent, catalogue, material) : roomBelow(store, catalogue, material);
    const wanted = Math.min(input.qty ?? Number.MAX_SAFE_INTEGER, room);
    const qty = removeMaterial(isLoading ? other : agent.inventory, material, wanted);
    addMaterial(isLoading ? agent.inventory : other, material, qty);
    addMaterial(moved, material, qty);
  }
  return reportMove(state, agent, { ...input, op }, { cell, store, moved }, catalogue, events);
}

function roomBelow(store: StructureInstance | undefined, catalogue: CatalogueData, material: MaterialId): number {
  return store ? storeRoomKg(store, catalogue) / catalogue.materials[material].densityKgPerUnit : Number.MAX_SAFE_INTEGER;
}

interface Move {
  readonly cell: HexCell;
  readonly store: StructureInstance | undefined;
  readonly moved: MaterialRecord;
}

function reportMove(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput & { readonly op: keyof typeof DONE_WORDS },
  { cell, store, moved }: Move,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  const load = formatLoad(moved);
  if (!load) {
    return undone("nothing moved: the goods or the room for them were gone");
  }
  markDirtyAgent(state, agent.agentId);
  if (store) markDirtyStructure(state, store.structureId);
  else markDirtyCell(state, cell.h3Index);
  const foreignOwner = store && store.ownerNodeId !== agent.nodeId ? store.ownerNodeId : undefined;
  const where = store?.structureId ?? "open ground";
  const materials = ALL_MATERIALS.filter((m) => getMaterialQty(moved, m) >= 0.05);
  const goods = materials.join(", ");
  const leftBy = input.op === "pickup" ? lastToSetDown(cell, materials) : undefined;
  leaveTrace(state, agent, `${TRACE_WORDS[input.op]} ${goods}${store ? ` ${isLoadingOp(input.op) ? "from" : "in"} ${store.template} ${store.structureId}` : ""}`);
  emitEvent(state, events, {
    type: "CARGO_MOVED",
    agentId: agent.agentId,
    ...(foreignOwner ? { targetNodeId: foreignOwner } : {}),
    ...(store ? { structureId: store.structureId } : {}),
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${input.op} @ ${where}: ${load}`,
    data: {
      op: input.op, load,
      ...(foreignOwner && store ? { deed: `${TRACE_WORDS[input.op]} ${load} ${isLoadingOp(input.op) ? "from" : "in"} ${store.structureId}` } : {}),
      ...(leftBy ? { leftByAgentId: leftBy.byAgentId } : {}),
    },
  });
  const short = input.item !== "all" && input.qty !== undefined && getMaterialQty(moved, input.item) + 0.05 < input.qty ? ` of ${String(input.qty)} asked` : "";
  return done(`${load} ${DONE_WORDS[input.op]}${short}${store ? ` (${where})` : ""}, ${describeRack(agent, catalogue)}`);
}

export function completeGive(state: WorldState, agent: AgentUnit, input: GiveInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const peer = state.agents[input.targetAgentId];
  if (!peer || peer.h3Index !== agent.h3Index) {
    return undone("the other chassis is gone from this cell");
  }
  const qty = removeMaterial(agent.inventory, input.item, Math.min(input.qty, rackRoom(peer, catalogue, input.item)));
  if (qty <= 0) {
    return undone(`no ${input.item} aboard, or no room for it at ${peer.callsign}`);
  }
  addMaterial(peer.inventory, input.item, qty);
  markDirtyAgent(state, agent.agentId);
  markDirtyAgent(state, peer.agentId);
  const load = formatAmount(input.item, qty);
  leaveTrace(state, agent, `handed ${input.item} to ${peer.callsign}`);
  emitEvent(state, events, {
    type: "CARGO_TRANSFERRED",
    agentId: agent.agentId,
    targetAgentId: peer.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} transferred ${load} to ${peer.callsign}`,
    data: { item: input.item, qty },
  });
  return done(`${load} handed to ${peer.callsign}`);
}
