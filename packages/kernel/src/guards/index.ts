import { bomAndPowerGuard } from "./bom-and-power";
import { escrowGuard } from "./escrow-guard";
import { lifecycleGuard, subsystemLockGuard } from "./lifecycle-and-subsystem";
import { liftGuard } from "./lift-guard";
import { loadGuard } from "./load-guard";
import type { CommandGuard } from "./pipeline";
import { plateGuard } from "./plate-guard";
import { coLocationGuard, terrainFordGuard } from "./spatial-and-terrain";

export * from "./pipeline";
export * from "./lifecycle-and-subsystem";
export * from "./spatial-and-terrain";
export * from "./bom-and-power";
export * from "./escrow-guard";
export * from "./lift-guard";
export * from "./load-guard";
export * from "./plate-guard";

export const DEFAULT_GUARD_PIPELINE: readonly CommandGuard[] = [
  lifecycleGuard,
  subsystemLockGuard,
  coLocationGuard,
  escrowGuard,
  loadGuard,
  plateGuard,
  terrainFordGuard,
  liftGuard,
  bomAndPowerGuard,
];
