import { LIFT_MAX_CARGO_KG, LIFT_MIN_RANGE_KM, isStormOver, nextPodAtEpochMin } from "../commands/lift";
import { computeChassisStats } from "../helpers/chassis-math";
import { haversineKm } from "../helpers/hex-math";
import { fogOver } from "../helpers/acid-fog";
import type { DiegeticFault, HexCell } from "../types/index";
import type { CommandGuard, GuardContext } from "./pipeline";

const refuse = (message: string, code: DiegeticFault["code"] = "CMD_REJECTED"): DiegeticFault => ({
  code,
  message: `[CMD_REJECTED] ${message}`,
});

export const liftGuard: CommandGuard = (ctx) =>
  ctx.command.tool === "lift" ? (checkRoute(ctx, ctx.command.targetH3) ?? checkPodAndLoad(ctx)) : null;

const overhead = (ctx: GuardContext, cell: HexCell): string => (fogOver(ctx.state, cell) ? "acid fog, which pods pass only to a landing_pad," : "storm");

function checkRoute(ctx: GuardContext, targetH3: string): DiegeticFault | null {
  const from = ctx.state.cells[ctx.agent.h3Index];
  const to = ctx.state.cells[targetH3];
  if (!from || !to) return refuse("no orbital chart for that landing cell", "INVALID_TARGET");
  if (to.isWater && !to.fordableRuin) return refuse("landing cell is open water", "WATER_IMPENETRABLE");
  const km = haversineKm(from.lat, from.lon, to.lat, to.lon);
  if (km < LIFT_MIN_RANGE_KM) {
    return refuse(`landing cell is ${km.toFixed(0)} km away; pods cannot fly arcs under ${String(LIFT_MIN_RANGE_KM)} km, drive there instead`);
  }
  if (isStormOver(ctx.state, from)) return refuse(`${overhead(ctx, from)} overhead: pods cannot launch until it clears`);
  if (isStormOver(ctx.state, to)) return refuse(`${overhead(ctx, to)} over the landing ground: wait for it to clear or pick another cell`);
  return null;
}

function checkPodAndLoad(ctx: GuardContext): DiegeticFault | null {
  const cargoKg = computeChassisStats(ctx.agent, ctx.catalogue).cargoMassKg;
  if (cargoKg > LIFT_MAX_CARGO_KG) {
    return refuse(`cargo ${cargoKg.toFixed(0)} kg exceeds the pod limit of ${String(LIFT_MAX_CARGO_KG)} kg: leave the rest in a depot or on the ground`);
  }
  const backAt = nextPodAtEpochMin(ctx.state, ctx.agent.nodeId);
  if (backAt !== null) {
    const hours = Math.max(1, Math.ceil((backAt - ctx.state.clock.epochMin) / 60));
    return refuse(`both lift pods of your node are being serviced: next one ready in ${String(hours)} h`);
  }
  return null;
}
