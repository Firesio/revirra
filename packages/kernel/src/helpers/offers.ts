/** What waits in the lockers of depots for somebody to pay for it, and who gets to hear of it. */

import type { AgentUnit, CatalogueData, DepotStorageChannelSpec, EscrowOffer, StructureInstance, WorldState } from "../types/index";
import { formatAmount } from "./cargo-rack";
import { bearingDegrees, formatCompassDirection } from "./hex-math";
import { type RfHop, antennaOn, carries, hopDistanceKm } from "./rf-reach";
import { canNodeAccessStructure } from "./state-utils";

const MAX_OFFERS_HEARD = 6;

function lockerChannel(s: StructureInstance, catalogue: CatalogueData): DepotStorageChannelSpec | undefined {
  const channel = catalogue.designs[s.template]?.channels.find((c) => c.type === "DepotStorage");
  return channel?.type === "DepotStorage" ? channel : undefined;
}

/** The small carrier of a locker. A refit makes it stronger. */
export function lockerAntenna(state: WorldState, s: StructureInstance, catalogue: CatalogueData): RfHop | undefined {
  const cell = state.cells[s.h3Index];
  const channel = lockerChannel(s, catalogue);
  return cell && channel && s.status === "OPERATIONAL" ? antennaOn(state, cell, channel.offerKm * s.tier) : undefined;
}

/** A payment that waits for its seller is no offer. */
export const openOffers = (s: StructureInstance): EscrowOffer[] => (s.escrowOffers ?? []).filter((o) => !o.isPayment);

export function describeOffer({ offerId, offerItem, offerQty, requestItem, requestQty, targetNodeId }: EscrowOffer): string {
  return `offer ${offerId}: ${formatAmount(offerItem, offerQty)} for ${formatAmount(requestItem, requestQty)}${targetNodeId ? ` (reserved for NODE:${targetNodeId})` : ""}`;
}

interface Heard {
  readonly id: string;
  readonly km: number;
  readonly text: string;
}

function heardFrom(state: WorldState, unit: AgentUnit, s: StructureInstance, catalogue: CatalogueData): Heard[] {
  const offers = openOffers(s).filter((o) => o.targetNodeId === undefined || o.targetNodeId === unit.nodeId || o.sellerNodeId === unit.nodeId);
  const here = state.cells[unit.h3Index];
  const antenna = offers.length > 0 && canNodeAccessStructure(unit, s) ? lockerAntenna(state, s, catalogue) : undefined;
  if (!here || !antenna || !carries(antenna, here)) return [];
  const km = hopDistanceKm(antenna, here);
  const way = km < 0.1 ? "on this cell" : `${formatCompassDirection(bearingDegrees(here.lat, here.lon, antenna.cell.lat, antenna.cell.lon))} ${km.toFixed(1)} km, h3:${s.h3Index}`;
  return offers.map((offer) => ({ id: offer.offerId, km, text: `${describeOffer(offer)}, put there by NODE:${offer.sellerNodeId}, in ${s.template} ${s.structureId} of NODE:${s.ownerNodeId} ${way}` }));
}

/** The offers whose lockers this chassis hears where it stands, nearest first. */
export function describeOffersHeard(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): { text: string; key: string } {
  const heard = Object.values(state.structures).flatMap((s) => heardFrom(state, unit, s, catalogue)).sort((a, b) => a.km - b.km);
  const rest = heard.length - MAX_OFFERS_HEARD;
  const text = heard.slice(0, MAX_OFFERS_HEARD).map((one) => one.text).join(" | ");
  return { text: rest > 0 ? `${text} | +${String(rest)} more` : text, key: heard.map(({ id }) => id).join() };
}
