/** Which robots get a card under the map. */

import type { UnitView } from "./types.js";
import { resolveUnitStatus } from "./unit-status-badge.js";

const MAX_CARDS = 8;

export interface FleetGroup {
  readonly title: string;
  readonly units: readonly UnitView[];
}

export function fleetToShow(units: readonly UnitView[], ownedIds: readonly string[]): readonly FleetGroup[] {
  const own = units.filter((u) => ownedIds.includes(u.unitId));
  const alerts = units.filter((u) => !ownedIds.includes(u.unitId) && resolveUnitStatus(u).alert).slice(0, MAX_CARDS - own.length);
  return [{ title: "Yours", units: own }, { title: "In doubt", units: alerts }].filter((g) => g.units.length > 0);
}
