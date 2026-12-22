/**
 * One camera from the whole globe down to a single robot. It looks at a point on the ground
 * from `distKm` away, straight down from far off and leaning towards the horizon near the
 * ground, so there are no separate map levels to switch between.
 */

import { alongPath, cellKmAt, clamp, distanceKm, EARTH_KM, fromLocal, type LatLon, lerp, type LocalFrame, localFrame, RAD, smoothstep, toLocal, type Vec3, wrapLon } from "./geo.js";

export interface Camera extends LatLon {
  readonly distKm: number;
}

/** Somewhere to look. Without a distance: near enough to see one cell well on this screen. */
export interface Sight extends LatLon {
  readonly distKm?: number;
}

export const MIN_DIST_KM = 7;
export const MAX_DIST_KM = 24_000;
export const GLOBE_DIST_KM = 20_500;
const MAX_LAT = 84;
const MAX_PITCH = 52 * RAD;

export function clampCamera(c: Camera): Camera {
  return { lat: clamp(c.lat, -MAX_LAT, MAX_LAT), lon: wrapLon(c.lon), distKm: clamp(c.distKm, MIN_DIST_KM, MAX_DIST_KM) };
}

/** How far the view leans: 0 looks straight down. */
export function pitchFor(distKm: number): number {
  return MAX_PITCH * (1 - smoothstep(Math.log(30), Math.log(1600), Math.log(distKm)));
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface Projected extends ScreenPoint {
  /** False behind the horizon or behind the camera. */
  readonly visible: boolean;
  /** Pixels per kilometre at that depth. */
  readonly pxPerKm: number;
}

/** Everything needed to place things on the screen for one camera and screen size. */
export interface View {
  readonly camera: Camera;
  readonly width: number;
  readonly height: number;
  readonly focal: number;
  readonly sinPitch: number;
  readonly cosPitch: number;
  readonly frame: LocalFrame;
  readonly eye: Vec3;
  /** Kilometres per pixel in the middle of the screen. */
  readonly kmPerPx: number;
}

const focalFor = (width: number, height: number): number => 1.6 * Math.min(width, height);

/** Width of a watched cell on the screen. */
const WATCHED_CELL_PX = 240;
const WATCHED_CELL_PHONE_PX = 160;

export function closeUpKm(at: LatLon, width: number, height: number): number {
  return Math.max(MIN_DIST_KM, (cellKmAt(at) * focalFor(width, height)) / (width < 700 ? WATCHED_CELL_PHONE_PX : WATCHED_CELL_PX));
}

export function makeView(camera: Camera, width: number, height: number): View {
  const pitch = pitchFor(camera.distKm);
  const sinPitch = Math.sin(pitch); const cosPitch = Math.cos(pitch);
  const focal = focalFor(width, height);
  return {
    camera, width, height, focal, sinPitch, cosPitch, frame: localFrame(camera),
    eye: [0, -sinPitch * camera.distKm, cosPitch * camera.distKm], kmPerPx: camera.distKm / focal,
  };
}

/** Whether the Earth stands between the eye and a point. */
function isHidden(eye: Vec3, p: Vec3): boolean {
  const ex = eye[0]; const ey = eye[1]; const ez = eye[2] + EARTH_KM;
  const dx = p[0] - eye[0]; const dy = p[1] - eye[1]; const dz = p[2] - eye[2];
  const t = -(ex * dx + ey * dy + ez * dz) / (dx * dx + dy * dy + dz * dz);
  if (t <= 0 || t >= 1) return false;
  return Math.hypot(ex + dx * t, ey + dy * t, ez + dz * t) < EARTH_KM - 0.05;
}

export function project(view: View, at: LatLon, altitudeKm = 0): Projected {
  const p = toLocal(view.frame, at, altitudeKm);
  const vx = p[0] - view.eye[0]; const vy = p[1] - view.eye[1]; const vz = p[2] - view.eye[2];
  const depth = vy * view.sinPitch - vz * view.cosPitch;
  if (depth <= 0.01) return { x: -1e4, y: -1e4, visible: false, pxPerKm: 0 };
  const pxPerKm = view.focal / depth;
  return {
    x: view.width / 2 + vx * pxPerKm,
    y: view.height / 2 - (vy * view.cosPitch + vz * view.sinPitch) * pxPerKm,
    visible: !isHidden(view.eye, p), pxPerKm,
  };
}

/** The ground under a pixel, or `null` for the sky. */
export function unproject(view: View, x: number, y: number): LatLon | null {
  const right = (x - view.width / 2) / view.focal; const up = (view.height / 2 - y) / view.focal;
  const len = Math.hypot(right, up, 1);
  const d: Vec3 = [right / len, (view.sinPitch + up * view.cosPitch) / len, (up * view.sinPitch - view.cosPitch) / len];
  const o = view.eye;
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2] + EARTH_KM * d[2];
  const c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + 2 * EARTH_KM * o[2];
  const disc = b * b - c;
  if (disc < 0 || b >= 0) return null;
  const t = c / (-b + Math.sqrt(disc));
  return fromLocal(view.frame, [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]);
}

/** Moves the camera until `grabbed` lies under the pixel again. */
function holdPoint(camera: Camera, grabbed: LatLon, x: number, y: number, width: number, height: number): Camera {
  let next = camera;
  for (let i = 0; i < 3; i += 1) {
    const under = unproject(makeView(next, width, height), x, y);
    if (!under) return next;
    next = clampCamera({ ...next, lat: next.lat + grabbed.lat - under.lat, lon: next.lon + wrapLon(grabbed.lon - under.lon) });
  }
  return next;
}

/** Turns the globe by a share of its size: for keys, inertia and drags that start in the sky. */
export function panByPixels(view: View, dx: number, dy: number): Camera {
  const degPerPx = Math.min(0.28, view.kmPerPx / (EARTH_KM * RAD));
  const { lat, lon, distKm } = view.camera;
  return clampCamera({ lat: lat + (dy * degPerPx) / Math.max(0.6, view.cosPitch), lon: lon - (dx * degPerPx) / Math.max(0.2, Math.cos(lat * RAD)), distKm });
}

/** The ground that was under the finger stays under it. */
export function dragTo(view: View, from: ScreenPoint, to: ScreenPoint): Camera {
  const grabbed = unproject(view, from.x, from.y);
  const target = unproject(view, to.x, to.y);
  // Close to the limb a pixel covers a huge arc, so holding the point would spin the globe.
  if (!grabbed || !target || distanceKm(grabbed, view.camera) > EARTH_KM * 1.1 || distanceKm(target, view.camera) > EARTH_KM * 1.1) return panByPixels(view, to.x - from.x, to.y - from.y);
  return holdPoint(view.camera, grabbed, to.x, to.y, view.width, view.height);
}

/** `ratio` above 1 comes closer. The ground under `anchor` stays where it is. */
export function zoomAt(view: View, ratio: number, anchor: ScreenPoint): Camera {
  if (!Number.isFinite(ratio) || ratio <= 0) return view.camera;
  const next = clampCamera({ ...view.camera, distKm: view.camera.distKm / ratio });
  const held = unproject(view, anchor.x, anchor.y);
  if (!held || distanceKm(held, view.camera) > EARTH_KM * 0.9) return next;
  return holdPoint(next, held, anchor.x, anchor.y, view.width, view.height);
}

export interface Flight {
  readonly from: Camera;
  readonly to: Camera;
  /** Extra height on the way, so a long flight shows where it goes. */
  readonly climb: number;
  readonly startMs: number;
  readonly durationMs: number;
}

export function planFlight(from: Camera, to: Camera, nowMs: number): Flight {
  const target = clampCamera(to);
  const ground = distanceKm(from, target);
  const climb = Math.max(0, Math.log(Math.max(1, ground * 1.3)) - (Math.log(from.distKm) + Math.log(target.distKm)) / 2);
  const legs = climb + Math.abs(Math.log(from.distKm / target.distKm)) * 0.55;
  return { from, to: target, climb, startMs: nowMs, durationMs: clamp(750 + legs * 620, 750, 5200) };
}

export function flightAt(f: Flight, nowMs: number): { readonly camera: Camera; readonly done: boolean } {
  const t = clamp((nowMs - f.startMs) / f.durationMs, 0, 1);
  if (t >= 1) return { camera: f.to, done: true };
  const height = t * t * (3 - 2 * t);
  // The ground moves mostly in the middle, while the view is high.
  const travel = f.climb > 0.4 ? smoothstep(0.14, 0.8, t) : height;
  const distKm = Math.exp(lerp(Math.log(f.from.distKm), Math.log(f.to.distKm), height) + f.climb * 4 * height * (1 - height));
  return { camera: clampCamera({ ...alongPath(f.from, f.to, travel), distKm }), done: false };
}
