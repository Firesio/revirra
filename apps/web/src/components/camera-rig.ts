/** Moves the camera: by hand, by momentum, by a planned flight. */

import { type Camera, clampCamera, dragTo, type Flight, flightAt, GLOBE_DIST_KM, makeView, panByPixels, planFlight, type ScreenPoint, type View, zoomAt } from "../camera.js";

interface ZoomGoal {
  readonly distKm: number;
  readonly anchor: ScreenPoint;
}

const GLIDE_STOP = 0.02;

export class CameraRig {
  camera: Camera = { lat: 18, lon: 20, distKm: GLOBE_DIST_KM };
  width = 1;
  height = 1;
  private flight: Flight | null = null;
  private goal: ZoomGoal | null = null;
  private glide: { vx: number; vy: number } | null = null;

  view(): View {
    return makeView(this.camera, this.width, this.height);
  }

  /** Where the present movement ends: only the ground there is worth loading. */
  destination(): View {
    const end = this.flight ? this.flight.to : this.goal ? { ...this.camera, distKm: this.goal.distKm } : this.camera;
    return makeView(end, this.width, this.height);
  }

  get isMoving(): boolean {
    return this.flight !== null || this.goal !== null || this.glide !== null;
  }

  stop(): void {
    this.flight = null; this.goal = null; this.glide = null;
  }

  flyTo(to: Camera, nowMs: number, instantly: boolean): void {
    this.stop();
    if (instantly) this.camera = clampCamera(to);
    else this.flight = planFlight(this.camera, to, nowMs);
  }

  drag(from: ScreenPoint, to: ScreenPoint): void {
    this.stop();
    this.camera = dragTo(this.view(), from, to);
  }

  pan(dx: number, dy: number): void {
    this.stop();
    this.camera = panByPixels(this.view(), dx, dy);
  }

  zoomNow(ratio: number, anchor: ScreenPoint): void {
    this.stop();
    this.camera = zoomAt(this.view(), ratio, anchor);
  }

  /** Eases towards the new distance; further calls add up. */
  zoomSoftly(ratio: number, anchor: ScreenPoint): void {
    const distKm = clampCamera({ ...this.camera, distKm: (this.goal?.distKm ?? this.camera.distKm) / ratio }).distKm;
    this.stop();
    this.goal = { distKm, anchor };
  }

  letGlide(vx: number, vy: number): void {
    this.glide = { vx, vy };
  }

  step(nowMs: number, dtMs: number): void {
    if (this.flight) {
      const { camera, done } = flightAt(this.flight, nowMs);
      this.camera = camera;
      if (done) this.flight = null;
    } else if (this.goal) {
      const left = Math.log(this.camera.distKm / this.goal.distKm);
      const part = Math.abs(left) < 0.004 ? 1 : 1 - Math.exp(-dtMs / 85);
      this.camera = zoomAt(this.view(), Math.exp(left * part), this.goal.anchor);
      if (part === 1) this.goal = null;
    } else if (this.glide) {
      const { vx, vy } = this.glide;
      this.camera = panByPixels(this.view(), vx * dtMs, vy * dtMs);
      const slow = Math.exp(-dtMs / 260);
      this.glide = Math.hypot(vx, vy) * slow < GLIDE_STOP ? null : { vx: vx * slow, vy: vy * slow };
    }
  }
}
