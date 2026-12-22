/** What a wheel turn or a press means. */

export type InputMode = "auto" | "trackpad" | "mouse";

export interface WheelLike {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

const DRAG_PX = 6;

export function wheelIntent(e: WheelLike, mode: InputMode): "pan" | "zoom" {
  if (e.ctrlKey || e.metaKey || mode === "mouse") return "zoom";
  if (mode === "trackpad") return "pan";
  const finePixels = e.deltaMode === 0 && Math.abs(e.deltaY) < 42 && !Number.isInteger(e.deltaY / 100);
  return Math.abs(e.deltaX) > 0 || finePixels ? "pan" : "zoom";
}

/** Pixels per wheel unit: browsers report lines or pages too. */
export function wheelScale(deltaMode: number): number {
  return deltaMode === 1 ? 16 : deltaMode === 2 ? 120 : 1;
}

export function wheelZoomRatio(e: WheelLike): number {
  const delta = Math.max(-180, Math.min(180, e.deltaY * wheelScale(e.deltaMode)));
  return Math.exp(-delta * (e.ctrlKey || e.metaKey ? 0.012 : 0.0035));
}

export function isDrag(x0: number, y0: number, x1: number, y1: number): boolean {
  return Math.hypot(x1 - x0, y1 - y0) > DRAG_PX;
}
