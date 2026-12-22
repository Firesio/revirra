/** Turns fingers, mouse and trackpad into camera moves and taps. */

import type { ScreenPoint } from "../camera.js";
import { type InputMode, isDrag, wheelIntent, wheelScale, wheelZoomRatio } from "../input.js";
import type { CameraRig } from "./camera-rig.js";

export interface MapInputEvents {
  readonly rig: CameraRig;
  readonly mode: () => InputMode;
  readonly reducedMotion: () => boolean;
  readonly onTouched: () => void;
  readonly onMoved: () => void;
  readonly onTap: (at: ScreenPoint) => void;
  readonly onDoubleTap: (at: ScreenPoint) => void;
  readonly onHover: (at: ScreenPoint | null) => void;
}

interface Drag {
  readonly start: ScreenPoint;
  last: ScreenPoint;
  lastMs: number;
  vx: number;
  vy: number;
  moved: boolean;
}

const DOUBLE_TAP_MS = 320;

export class MapInput {
  private readonly el: HTMLElement;
  private readonly on: MapInputEvents;
  private readonly fingers = new Map<number, ScreenPoint>();
  private readonly gone = new AbortController();
  private drag: Drag | null = null;
  private lastTap: { readonly at: ScreenPoint; readonly ms: number } | null = null;
  private gestureScale = 1;

  constructor(el: HTMLElement, on: MapInputEvents) {
    this.el = el; this.on = on;
    const { signal } = this.gone;
    el.addEventListener("pointerdown", (e) => { this.down(e); }, { signal });
    el.addEventListener("pointermove", (e) => { this.move(e); }, { signal });
    el.addEventListener("pointerup", (e) => { this.up(e, true); }, { signal });
    el.addEventListener("pointercancel", (e) => { this.up(e, false); }, { signal });
    el.addEventListener("pointerleave", () => { on.onHover(null); }, { signal });
    el.addEventListener("wheel", (e) => { this.wheel(e); }, { signal, passive: false });
    // Safari reports a trackpad pinch as its own kind of event.
    el.addEventListener("gesturestart", (e) => { e.preventDefault(); this.gestureScale = 1; }, { signal, passive: false });
    el.addEventListener("gesturechange", (e) => { this.gesture(e); }, { signal, passive: false });
  }

  stop(): void {
    this.gone.abort();
  }

  private at(e: { readonly clientX: number; readonly clientY: number }): ScreenPoint {
    const box = this.el.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  private down(e: PointerEvent): void {
    const at = this.at(e);
    this.on.rig.stop();
    this.el.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, at);
    this.drag = this.fingers.size === 1 ? { start: at, last: at, lastMs: e.timeStamp, vx: 0, vy: 0, moved: false } : null;
  }

  private move(e: PointerEvent): void {
    const at = this.at(e);
    const before = this.fingers.get(e.pointerId);
    if (!before) { if (e.pointerType === "mouse") this.on.onHover(at); return; }
    if (this.fingers.size === 2) { this.on.onTouched(); this.pinch(e.pointerId, before, at); return; }
    const d = this.drag;
    this.fingers.set(e.pointerId, at);
    if (!d) return;
    if (!d.moved && !isDrag(d.start.x, d.start.y, at.x, at.y)) return;
    if (!d.moved) this.on.onTouched();
    d.moved = true;
    const dt = Math.max(4, e.timeStamp - d.lastMs);
    d.vx = d.vx * 0.4 + ((at.x - d.last.x) / dt) * 0.6; d.vy = d.vy * 0.4 + ((at.y - d.last.y) / dt) * 0.6;
    this.on.rig.drag(d.last, at);
    d.last = at; d.lastMs = e.timeStamp;
    this.on.onMoved();
  }

  private pinch(id: number, before: ScreenPoint, at: ScreenPoint): void {
    const other = [...this.fingers].find(([key]) => key !== id)?.[1];
    this.fingers.set(id, at);
    if (!other) return;
    const ratio = Math.hypot(at.x - other.x, at.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y));
    const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
    this.on.rig.drag({ x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }, middle);
    this.on.rig.zoomNow(ratio, middle);
    this.on.onMoved();
  }

  private up(e: PointerEvent, finished: boolean): void {
    this.fingers.delete(e.pointerId);
    const d = this.drag;
    this.drag = null;
    if (!d || !finished) return;
    if (!d.moved) { this.tap(d.start, e.timeStamp); return; }
    if (!this.on.reducedMotion() && Math.hypot(d.vx, d.vy) > 0.08 && e.timeStamp - d.lastMs < 110) { this.on.rig.letGlide(d.vx, d.vy); this.on.onMoved(); }
  }

  private tap(at: ScreenPoint, ms: number): void {
    const last = this.lastTap;
    this.lastTap = { at, ms };
    if (last && ms - last.ms < DOUBLE_TAP_MS && !isDrag(last.at.x, last.at.y, at.x, at.y)) { this.lastTap = null; this.on.onDoubleTap(at); } else this.on.onTap(at);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.on.onTouched();
    if (wheelIntent(e, this.on.mode()) === "pan") this.on.rig.pan(-e.deltaX * wheelScale(e.deltaMode), -e.deltaY * wheelScale(e.deltaMode));
    else this.on.rig.zoomSoftly(wheelZoomRatio(e), this.at(e));
    this.on.onMoved();
  }

  private gesture(e: Event): void {
    e.preventDefault();
    const scale: unknown = Reflect.get(e, "scale");
    if (typeof scale !== "number" || !(scale > 0)) return;
    this.on.onTouched();
    this.on.rig.zoomNow(scale / this.gestureScale, { x: this.on.rig.width / 2, y: this.on.rig.height / 2 });
    this.gestureScale = scale;
    this.on.onMoved();
  }
}
