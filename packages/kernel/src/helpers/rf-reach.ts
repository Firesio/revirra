/**
 * How far a regional call carries. A signal runs along the ground until the curve of the Earth takes it, so the height of
 * both antennas decides, and every radio relay that hears a call sends it on from where it stands.
 */

import type { AgentUnit, CatalogueData, H3Index, HexCell, RfRelayChannelSpec, StructureInstance, WorldState } from "../types/index";
import { haversineKm } from "./hex-math";
import { canNodeAccessStructure, hasActiveWeather } from "./state-utils";

const LOCAL_RANGE_KM = 1.6;
const STORM_SHARE = 0.55;
const JAMMED_SHARE = 0.35;
/** Kilometres to the horizon for the square root of each metre of height, refraction left out. */
const HORIZON_KM = 3.57;
/** What the aerial of a chassis clears by itself. */
const AERIAL_M = 0.7;

const horizonKm = ({ reliefM }: Pick<HexCell, "reliefM">): number => HORIZON_KM * Math.sqrt(Math.max(0, reliefM) + AERIAL_M);
/** Two plain aerials on flat ground. */
const LEVEL_KM = 2 * horizonKm({ reliefM: 0 });

/** One antenna a call goes out from. */
export interface RfHop {
  readonly cell: HexCell;
  /** How far it is heard on flat ground. */
  readonly levelKm: number;
  /** What storm and jamming leave of its power. */
  readonly share: number;
  /** Only the short-range set: height gives it nothing. */
  readonly isShort?: boolean;
  /** The relay that sends it on; absent for the antenna of the sender. */
  readonly relayId?: string;
}

/** `flatKm` is what the antenna covers between flat ground and flat ground; whatever it has over a plain aerial comes on top anywhere. */
export function antennaOn(state: WorldState, cell: HexCell, flatKm: number): RfHop {
  const share = powerLeft(state, cell);
  return { cell, share, levelKm: (horizonKm(cell) + LEVEL_KM / 2 + flatKm - LEVEL_KM) * share };
}

/** How far this antenna is heard by a receiver as high as that one stands. */
export function reachKm({ cell, levelKm, share, isShort }: RfHop, to: Pick<HexCell, "reliefM">): number {
  return isShort || cell === to ? levelKm : levelKm + (horizonKm(to) - LEVEL_KM / 2) * share;
}

/** The antenna of a chassis where it stands. */
export function ownAntenna(state: WorldState, unit: AgentUnit, flatKm: number): RfHop | undefined {
  const cell = state.cells[unit.h3Index];
  return cell && antennaOn(state, cell, flatKm);
}

/** The antenna of the sender first, then the relays in the order the call reaches them. */
export function planHops(state: WorldState, sender: AgentUnit, scope: "local" | "regional", flatKm: number, catalogue: CatalogueData): RfHop[] {
  const own = ownAntenna(state, sender, flatKm);
  if (!own) return [];
  if (scope === "local") return [{ cell: own.cell, levelKm: LOCAL_RANGE_KM, share: 1, isShort: true }];
  const hops: RfHop[] = [own];
  let waiting = relaysOpenTo(state, sender, catalogue);
  for (const hop of hops) {
    const heard = waiting.filter((relay) => carries(hop, relay.cell));
    waiting = waiting.filter((relay) => !heard.includes(relay));
    hops.push(...heard);
  }
  return hops;
}

export function relayChannel(s: StructureInstance, catalogue: CatalogueData): RfRelayChannelSpec | undefined {
  const channel = catalogue.designs[s.template]?.channels.find((c) => c.type === "RfRelay");
  return channel?.type === "RfRelay" ? channel : undefined;
}

/** The antenna of a relay; nothing while it is silent. */
export function relayAntenna(state: WorldState, s: StructureInstance, catalogue: CatalogueData): RfHop | undefined {
  const cell = state.cells[s.h3Index];
  const channel = relayChannel(s, catalogue);
  if (!cell || !channel || s.status !== "OPERATIONAL" || s.isOnAir !== true) return undefined;
  return { ...antennaOn(state, cell, channel.rangeKm), relayId: s.structureId };
}

function relaysOpenTo(state: WorldState, sender: AgentUnit, catalogue: CatalogueData): RfHop[] {
  return Object.values(state.structures).flatMap((s) => (canNodeAccessStructure(sender, s) ? (relayAntenna(state, s, catalogue) ?? []) : []));
}

/** The relays whose signal this chassis receives where it stands, open to it or not. */
export function relaysHeardBy(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): StructureInstance[] {
  const cell = state.cells[unit.h3Index];
  return Object.values(state.structures).filter((s) => {
    const hop = relayAntenna(state, s, catalogue);
    return cell !== undefined && hop !== undefined && carries(hop, cell);
  });
}

export const hopDistanceKm = (hop: RfHop, cell: HexCell): number => haversineKm(hop.cell.lat, hop.cell.lon, cell.lat, cell.lon);

export const carries = (hop: RfHop, cell: HexCell): boolean => hopDistanceKm(hop, cell) <= reachKm(hop, cell);

/** The antenna a receiver takes a call from: the sender itself where it reaches, else the nearest relay. */
export function hopHeardAt(hops: readonly RfHop[], cell: HexCell): RfHop | undefined {
  const [own, ...relays] = hops;
  if (!own || carries(own, cell)) return own;
  return relays.filter((hop) => carries(hop, cell)).sort((a, b) => hopDistanceKm(a, cell) - hopDistanceKm(b, cell))[0];
}

function powerLeft(state: WorldState, cell: HexCell): number {
  return (hasActiveWeather(state, "acid_dust_front", cell) ? STORM_SHARE : 1) * (isJammedAt(state, cell.h3Index) ? JAMMED_SHARE : 1);
}

function isJammedAt(state: WorldState, h3Index: H3Index): boolean {
  const cell = state.cells[h3Index];
  if (!cell) return false;
  return Object.values(state.agents).some((unit) => {
    const from = state.cells[unit.h3Index];
    const isJamming = unit.jammingUntilEpochMin !== null && unit.jammingUntilEpochMin > state.clock.epochMin;
    return from !== undefined && isJamming && haversineKm(cell.lat, cell.lon, from.lat, from.lon) <= unit.jammingRadiusKm;
  });
}
