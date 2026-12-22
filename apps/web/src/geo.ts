/** Places on the globe. Distances are kilometres, angles in degrees unless a name says otherwise. */

export const EARTH_KM = 6371;
export const RAD = Math.PI / 180;

export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}

export type Vec3 = readonly [x: number, y: number, z: number];

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smoothstep(from: number, to: number, v: number): number {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function unitVector({ lat, lon }: LatLon): Vec3 {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}

export function toLatLon(v: Vec3): LatLon {
  return { lat: Math.atan2(v[2], Math.hypot(v[0], v[1])) / RAD, lon: Math.atan2(v[1], v[0]) / RAD };
}

export function distanceKm(a: LatLon, b: LatLon): number {
  const s = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** The point a share `t` of the way along the shortest path from `a` to `b`. */
export function alongPath(a: LatLon, b: LatLon, t: number): LatLon {
  const p = unitVector(a); const q = unitVector(b);
  const angle = Math.acos(clamp(dot(p, q), -1, 1));
  if (angle < 1e-6) return { lat: lerp(a.lat, b.lat, t), lon: wrapLon(a.lon + wrapLon(b.lon - a.lon) * t) };
  const wa = Math.sin((1 - t) * angle) / Math.sin(angle); const wb = Math.sin(t * angle) / Math.sin(angle);
  return toLatLon([p[0] * wa + q[0] * wb, p[1] * wa + q[1] * wb, p[2] * wa + q[2] * wb]);
}

/** East, north and up at a point: the axes of the ground around it. */
export interface LocalFrame {
  readonly east: Vec3;
  readonly north: Vec3;
  readonly up: Vec3;
}

export function localFrame({ lat, lon }: LatLon): LocalFrame {
  const sa = Math.sin(lat * RAD); const ca = Math.cos(lat * RAD);
  const so = Math.sin(lon * RAD); const co = Math.cos(lon * RAD);
  return { east: [-so, co, 0], north: [-sa * co, -sa * so, ca], up: [ca * co, ca * so, sa] };
}

/** Kilometres east, north and up from the middle of `frame`. */
export function toLocal(frame: LocalFrame, at: LatLon, altitudeKm = 0): Vec3 {
  const p = unitVector(at);
  const r = EARTH_KM + altitudeKm;
  return [r * dot(p, frame.east), r * dot(p, frame.north), r * dot(p, frame.up) - EARTH_KM];
}

export function fromLocal(frame: LocalFrame, p: Vec3): LatLon {
  const u = p[2] + EARTH_KM;
  const axis = (i: 0 | 1 | 2): number => p[0] * frame.east[i] + p[1] * frame.north[i] + u * frame.up[i];
  return toLatLon([axis(0), axis(1), axis(2)]);
}
