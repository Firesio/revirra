/** Landmarks are named by what they are: there is at most one on a cell. */

import type { HexCell } from "../types/index";

/** Ground heat from which a borehead can feed a tap. */
export const VENT_INDEX = 0.4;

/** True when `name` is what stands on this cell. */
export function isLandmarkHere(cell: HexCell, name: string): boolean {
  if (name === "geothermal_vent") {
    return cell.geothermalIndex >= VENT_INDEX;
  }
  return cell.poi !== null && (cell.poi.type === name || (cell.poi.type === "bio_vault" && name === "vault_cryo_core"));
}
