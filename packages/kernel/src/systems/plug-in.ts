/** A parked chassis takes what the producers of its own node leave over; nobody has to order it. */

import { drawPlugKwh, missingChargeKwh } from "../helpers/cell-bus";
import { markDirtyAgent } from "../helpers/state-utils";
import { isUnderWay } from "../helpers/unit-power";
import type { AgentUnit, CatalogueData, WorldState } from "../types/index";

const isCharging = ({ taskQueue: [head] }: AgentUnit): boolean => head?.input.tool === "service" && head.input.action === "recharge";
const isAwakeOrSealed = (unit: AgentUnit): boolean => unit.lifecycleState === "ACTIVE" || unit.lifecycleState === "SEALED_STANDBY";

/** Banks are left alone, and so is a cell where somebody charges by order. */
export function chargeParkedChassis(state: WorldState, dtHours: number, catalogue: CatalogueData): void {
  const units = Object.values(state.agents).filter((unit) => !unit.transit && isAwakeOrSealed(unit));
  const taken = new Set(units.filter(isCharging).map((unit) => unit.h3Index));
  const waiting = units.filter((unit) => !isUnderWay(unit) && !taken.has(unit.h3Index));
  waiting.sort((a, b) => a.chassis.batteryKwh - b.chassis.batteryKwh);
  for (const unit of waiting) {
    const drawn = drawPlugKwh(state, unit, Math.min(missingChargeKwh(unit, catalogue), catalogue.power.plugKw * dtHours), catalogue);
    if (drawn <= 0) continue;
    unit.chassis.batteryKwh += drawn;
    markDirtyAgent(state, unit.agentId);
  }
}
