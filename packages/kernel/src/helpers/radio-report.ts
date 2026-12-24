/** What a chassis reads of its own radio: how far it carries from here, which relays it hears, and where CH-00 stands. */

import { beaconRestMin, describeBeacon } from "../commands/class1-rf-network";
import type { AgentUnit, CatalogueData, StructureInstance, WorldState } from "../types/index";
import { computeChassisStats } from "./chassis-math";
import { carries, ownAntenna, reachKm, type RfHop, relayAntenna, relaysHeardBy } from "./rf-reach";
import { canNodeAccessStructure } from "./state-utils";

/** Somebody on flat ground, the usual receiver. */
const LEVEL = { reliefM: 0 };

function describeRelay(state: WorldState, unit: AgentUnit, relay: StructureInstance, catalogue: CatalogueData): string {
  const antenna = relayAntenna(state, relay, catalogue);
  const km = antenna ? reachKm(antenna, LEVEL).toFixed(0) : "0";
  return `${relay.structureId} of NODE:${relay.ownerNodeId} ${canNodeAccessStructure(unit, relay) ? `sends its calls on for ${km} km` : "is locked to it"}`;
}

/** Carriers of other nodes that come in here; whose they are and where, a scan tells. */
function strangersHeard(state: WorldState, unit: AgentUnit, antenna: RfHop): number {
  return Object.values(state.agents).filter((peer) => {
    const cell = state.cells[peer.h3Index];
    return peer.nodeId !== unit.nodeId && peer.lifecycleState !== "DESTROYED" && !peer.transit && cell !== undefined && carries(antenna, cell);
  }).length;
}

export function describeRadio(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): { text: string; key: string } {
  const antenna = ownAntenna(state, unit, computeChassisStats(unit, catalogue).rfRangeKm);
  if (!antenna) return { text: "", key: "" };
  const km = reachKm(antenna, LEVEL).toFixed(1);
  const relays = relaysHeardBy(state, unit, catalogue).map((relay) => describeRelay(state, unit, relay, catalogue));
  const strangers = strangersHeard(state, unit, antenna);
  const text = [
    `a regional call from here carries ${km} km over flat ground`,
    strangers > 0 ? `carriers of other nodes coming in: ${String(strangers)}` : "no carrier of another node comes in",
    relays.length > 0 ? `radio_relay heard: ${relays.join(", ")}` : "no radio_relay heard",
    describeBeacon(state, unit.nodeId),
  ].join(" | ");
  return { text, key: [km, strangers, ...relays, beaconRestMin(state, unit.nodeId) > 0].join("|") };
}
