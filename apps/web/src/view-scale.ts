/**
 * Every screen-size decision of the map: where one view hands over to the next, how big a mark is
 * and how many names fit. Marks follow the hex they stand on, inside limits that keep them legible.
 */

import { type FitView, fitZoomFor, HEX_RADIUS } from "./renderer-geometry.js";
import type { MapHexCell } from "./types.js";

/** `narrow` stacks the HUD, `short` is a phone on its side. `styles.css` uses the same limits. */
export type ScreenForm = "wide" | "narrow" | "short";

const NARROW_PX = 900;
const SHORT_PX = 500;

export function screenForm(width: number, height: number): ScreenForm {
  if (height <= SHORT_PX) return "short";
  return width <= NARROW_PX ? "narrow" : "wide";
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const INSETS = {
  wide: { insetTop: 120, insetBottom: 90 },
  narrow: { insetTop: 130, insetBottom: 190 },
  short: { insetTop: 64, insetBottom: 96 },
} as const;

function frame(width: number, height: number): Omit<FitView, "minZoom" | "maxZoom"> {
  const form = screenForm(width, height);
  return { width, height, ...INSETS[form], insetX: form !== "wide" ? 12 : width > 1280 ? 160 : 60 };
}

/**
 * The zoom where the sector view hands over to the ground view: a little before all charted ground
 * fills the screen, so the ground view of a small sector still shows all of it. A young sector of a few cells hands over late, so its overview is never a dot.
 */
export function viewSplit(cells: readonly MapHexCell[], width: number, height: number): number {
  return clamp(fitZoomFor(cells.filter((c) => c.explored), frame(width, height)) * 0.85, 0.62, 1.3);
}

export function fitViewFor(tier: "regional" | "tactical", split: number, width: number, height: number): FitView {
  const wide = screenForm(width, height) === "wide";
  const zooms = tier === "regional"
    ? { minZoom: wide ? 0.3 : 0.36, maxZoom: split * 0.86 }
    : { minZoom: split * 1.15, maxZoom: Math.max(split * 1.15, wide ? 1.5 : 1.15) };
  return { ...frame(width, height), ...zooms };
}

/** Radius of a robot pin in the sector view. */
export function pinRadius(zoom: number): number {
  return clamp(HEX_RADIUS * zoom * 0.42, 13, 28);
}

/** Radius of a structure or landmark mark in the sector view. Below `SITE_DOT_R` it is a plain dot. */
export function siteRadius(zoom: number): number {
  return clamp(HEX_RADIUS * zoom * 0.27, 4, 15);
}

export const SITE_DOT_R = 7.5;

/** With more robots than this in view, only the ones that matter are named on the map. */
export function nameLimit(width: number): number {
  return width < 700 ? 4 : 8;
}
