import { bomAndPowerGuard } from "./bom-and-power";
import { lifecycleGuard, subsystemLockGuard } from "./lifecycle-and-subsystem";
import type { CommandGuard } from "./pipeline";
import { coLocationGuard, terrainFordGuard } from "./spatial-and-terrain";

export * from "./pipeline";
export * from "./lifecycle-and-subsystem";
export * from "./spatial-and-terrain";
export * from "./bom-and-power";

export const DEFAULT_GUARD_PIPELINE: readonly CommandGuard[] = [
  lifecycleGuard,
  subsystemLockGuard,
  coLocationGuard,
  terrainFordGuard,
  bomAndPowerGuard,
];
