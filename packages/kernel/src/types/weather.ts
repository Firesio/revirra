import type { WeatherEventKind } from "./materials";
import type { AgentId, H3Index } from "./world";

/** A circle on the globe. */
export interface GeoArea {
  readonly lat: number;
  readonly lon: number;
  readonly radiusKm: number;
}

/** A low bank of acid that creeps over the ground on one course and is gone after some hours. */
export interface AcidFog {
  readonly fogId: string;
  readonly lat: number;
  readonly lon: number;
  readonly radiusKm: number;
  /** How high it reaches over the low ground. */
  readonly depthM: number;
  readonly towardDeg: number;
  readonly kmPerHour: number;
  readonly endsAtEpochMin: number;
  /** Units that already saw it coming. */
  readonly warnedUnitIds: AgentId[];
}

export interface ActiveWorldEvent {
  readonly eventId: string;
  readonly kind: WeatherEventKind;
  readonly startedAtEpochMin: number;
  readonly endsAtEpochMin: number;
  readonly precursorAtEpochMin: number;
  precursorEmitted: boolean;
  activeEmitted: boolean;
  endedEmitted: boolean;
  /** Units whose own instruments already reported this front. */
  warnedUnitIds: AgentId[];
  /** Ground under the front; nothing outside it feels the weather. */
  readonly area: GeoArea;
  readonly targetH3?: H3Index;
}
