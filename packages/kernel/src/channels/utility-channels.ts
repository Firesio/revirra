import type {
  RfRelayChannelSpec,
  SensorPrecursorChannelSpec,
  ShelterRetrofitBayChannelSpec,
} from "../types/index";
import type { ChannelContext } from "./registry";

/** Depot capacity is enforced at cargo deposit time; a depot draws no idle power. */
export function handleDepotStorage(): void {
  return;
}

export function handleShelterRetrofitBay(
  spec: ShelterRetrofitBayChannelSpec,
  ctx: ChannelContext,
): void {
  const availKw =
    ctx.hexPool.generatedKw +
    ctx.hexPool.storageAvailableKwh / Math.max(ctx.dtHours, 0.001) -
    ctx.hexPool.demandKw;
  if (availKw >= spec.idlePowerKw) {
    ctx.hexPool.demandKw += spec.idlePowerKw;
    ctx.hexPool.stormProtectionFactor = Math.max(
      ctx.hexPool.stormProtectionFactor,
      spec.stormProtectionFactor,
    );
  } else {
    ctx.hexPool.stormProtectionFactor = Math.max(
      ctx.hexPool.stormProtectionFactor,
      spec.stormProtectionFactor * 0.5,
    );
  }
}

export function handleRfRelay(
  spec: RfRelayChannelSpec,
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
  ctx.hexPool.rfRelayRangeKm = Math.max(ctx.hexPool.rfRelayRangeKm, spec.rangeKm);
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
  ctx.hexPool.forensicAttributionBonus = Math.max(
    ctx.hexPool.forensicAttributionBonus,
    spec.forensicAttributionBonus,
  );
}
