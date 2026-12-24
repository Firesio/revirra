import type {
  RfRelayChannelSpec,
  SensorPrecursorChannelSpec,
  ShelterRetrofitBayChannelSpec,
} from "../types/index";
import { availableKw, type ChannelContext } from "./registry";

/** Depot capacity is enforced at cargo deposit time; a depot draws no idle power. */
export function handleDepotStorage(): void {
  return;
}

export function handleShelterRetrofitBay(
  spec: ShelterRetrofitBayChannelSpec,
  ctx: ChannelContext,
): void {
  const isPowered = availableKw(ctx) >= spec.idlePowerKw;
  if (isPowered) ctx.hexPool.demandKw += spec.idlePowerKw;
  ctx.hexPool.shelterFactors[ctx.structure.structureId] = spec.stormProtectionFactor * (isPowered ? 1 : spec.unpoweredShare);
}

export function handleRfRelay(spec: RfRelayChannelSpec, ctx: ChannelContext): void {
  ctx.structure.isOnAir = availableKw(ctx) >= spec.upkeepKw;
  if (ctx.structure.isOnAir) ctx.hexPool.demandKw += spec.upkeepKw;
}

export function handleSensorPrecursor(
  spec: SensorPrecursorChannelSpec,
  ctx: ChannelContext,
): void {
  const availKw =
    ctx.hexPool.generatedKw +
    ctx.hexPool.storageAvailableKwh / Math.max(ctx.dtHours, 0.001) -
    ctx.hexPool.demandKw;
  if (availKw < spec.upkeepKw) {
    return;
  }
  ctx.hexPool.demandKw += spec.upkeepKw;
  ctx.hexPool.sensorPrecursorLeadHours = Math.max(
    ctx.hexPool.sensorPrecursorLeadHours,
    spec.precursorLeadHours,
  );
}
