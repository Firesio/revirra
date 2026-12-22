import type { LatLon } from "../geo.js";

export interface LandingChoice {
  /** `null` leaves the choice to the EQA: near somebody, on safe ground. */
  readonly at: LatLon | null;
  readonly label: string;
}

export const LAND_NEAR_OTHERS: LandingChoice = { at: null, label: "" };
