/** A filter tower holds as much of its field as it has current for: from the bus first, then from its own capacitors. */

import { acidArrivingAt } from "../helpers/acid-fog";
import { emitEvent, getMaterialQty, hasActiveWeather, markDirtyStructure } from "../helpers/state-utils";
import type { AirFilterChannelSpec, CatalogueData, HexCell, StructureInstance, WorldState } from "../types/index";
import { availableKw, type ChannelContext } from "./registry";

/** What there is for a tower to take out of the air, 0..1 of undiluted acid. */
export function airLoadOn(state: WorldState, s: StructureInstance, cell: HexCell, catalogue: CatalogueData): number {
  return hasActiveWeather(state, "acid_dust_front", cell) ? 1 : acidArrivingAt(state, cell, s.structureId, catalogue);
}

export const reserveRoomKwh = (s: StructureInstance, spec: AirFilterChannelSpec): number => Math.max(0, spec.reserveKwh * s.tier - (s.reserveKwh ?? 0));
export const residueRoomKg = (s: StructureInstance, spec: AirFilterChannelSpec): number => Math.max(0, spec.holdsKg * s.tier - getMaterialQty(s.storageInventory, "acid_residue"));

/** More acid in the air loads the field more. */
export const fullFieldKw = (spec: AirFilterChannelSpec, airLoad: number): number => spec.idleKw + (spec.loadKw - spec.idleKw) * airLoad;

export function handleAirFilter(spec: AirFilterChannelSpec, ctx: ChannelContext): void {
  const { structure: s, dtHours, hexPool } = ctx;
  const before = s.fieldStrength ?? 0;
  const fullKw = fullFieldKw(spec, airLoadOn(ctx.state, s, ctx.cell, ctx.catalogue));
  const wantedKw = residueRoomKg(s, spec) > 0 ? (fullKw * (s.throttlePct ?? 100)) / 100 : 0;
  const fromBusKw = Math.min(wantedKw, Math.max(0, availableKw(ctx)));
  const ownKwh = Math.min((wantedKw - fromBusKw) * dtHours, s.reserveKwh ?? 0);
  hexPool.demandKw += fromBusKw;
  hexPool.reserves.push({ structure: s, spec });
  s.reserveKwh = (s.reserveKwh ?? 0) - ownKwh;
  s.fieldStrength = Number((((fromBusKw + ownKwh / dtHours) / fullKw) * Math.max(0, s.integrityPct / 100)).toFixed(3));
  markDirtyStructure(ctx.state, s.structureId);
  if (before > 0 && s.fieldStrength <= 0) tellFieldDown(ctx, wantedKw > 0 ? "no current and nothing left in its capacitors" : s.throttlePct === 0 ? "throttle is at 0%" : `its hopper is full of acid_residue`);
}

function tellFieldDown({ state, events, structure: s }: ChannelContext, why: string): void {
  emitEvent(state, events, {
    type: "FIELD_DOWN",
    targetNodeId: s.ownerNodeId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `The field of filter_tower ${s.structureId} at h3:${s.h3Index} is down: ${why}. The ground it filtered lies open`,
  });
}

/** Lays charge into the capacitors on this bus, each alike; returns what they had no room for. */
export function fillReserves(state: WorldState, reserves: readonly { readonly structure: StructureInstance; readonly spec: AirFilterChannelSpec }[], kwh: number): number {
  let left = kwh;
  for (const [i, { structure, spec }] of reserves.entries()) {
    const taken = Math.min(reserveRoomKwh(structure, spec), left / (reserves.length - i));
    if (taken <= 0) continue;
    structure.reserveKwh = (structure.reserveKwh ?? 0) + taken;
    left -= taken;
    markDirtyStructure(state, structure.structureId);
  }
  return left;
}

