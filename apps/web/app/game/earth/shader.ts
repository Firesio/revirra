/** Draws the Earth for one pixel: a ray from the eye meets the sphere, then the ground there is coloured and lit. */

import { HEIGHT_SLOT, SLOTS, SURFACE_BORDER, SURFACE_SLOT } from "./tile-atlas.js";
import { GROUND_GLSL } from "./shader-ground.js";
import { WEATHER_GLSL } from "./shader-weather.js";

export const MAX_FRONTS = 6;

export const VERTEX_SHADER = `#version 300 es
in vec2 aAt;
out vec2 vAt;
void main() { vAt = aAt; gl_Position = vec4(aAt, 0.0, 1.0); }`;

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vAt;
out vec4 outColor;
uniform float uRound;         // 1 draws only a disc
uniform vec2 uHalf;          // half the screen over the focal length
uniform vec2 uPitch;         // sine, cosine
uniform float uDist;
uniform float uPixel;        // angle of one pixel
uniform vec3 uPlace;         // sine and cosine of latitude, longitude in degrees
uniform vec3 uSun;           // towards the sun, in local axes
uniform float uTime;         // seconds
uniform float uTiles;        // 0 far away, 1 when tiles are in use
uniform vec3 uSlot[${String(SLOTS * SLOTS)}];     // column, row and fade of the tile in each slot
uniform vec4 uGround;        // middle and half size of the charted ground picture, and its strength
uniform int uFronts;
uniform vec4 uFront[${String(MAX_FRONTS)}];     // local position and radius
uniform vec2 uFrontKind[${String(MAX_FRONTS)}]; // kind, strength
uniform sampler2D uLand, uHeight, uDry, uNoise, uSurfaceTiles, uHeightTiles, uChart;
const float R = 6371.0;
const float DEG = 57.29577951;
`;

const HELPERS = `
vec3 surfaceUnit(vec3 p, out vec2 geo) {
  float u = R + p.z;
  float x = u * uPlace.y - p.y * uPlace.x;
  float z = u * uPlace.x + p.y * uPlace.y;
  float dLon = atan(p.x, x);
  float lat = atan(z, length(vec2(p.x, x)));
  geo = vec2(lat * DEG, uPlace.z + dLon * DEG);
  geo.y -= 360.0 * floor((geo.y + 180.0) / 360.0);
  float lon = uPlace.z / DEG;
  return vec3(x * cos(lon) - p.x * sin(lon), x * sin(lon) + p.x * cos(lon), z);
}

// Height and slope of repeating rough ground, laid on the sphere from three sides.
vec4 rough(vec3 w, vec3 n, float wave, float footprint) {
  vec3 side = pow(abs(n), vec3(8.0));
  side /= side.x + side.y + side.z;
  float lod = log2(max(footprint / wave * 256.0, 0.001));
  vec3 q = w / wave;
  vec4 sum = vec4(0.0);
  if (side.x > 0.03) { vec3 t = textureLod(uNoise, q.yz, lod).rgb * 2.0 - 1.0; sum += side.x * vec4(t.x, 0.0, t.y, t.z); }
  if (side.y > 0.03) { vec3 t = textureLod(uNoise, q.zx + 0.37, lod).rgb * 2.0 - 1.0; sum += side.y * vec4(t.x, t.z, 0.0, t.y); }
  if (side.z > 0.03) { vec3 t = textureLod(uNoise, q.xy + 0.71, lod).rgb * 2.0 - 1.0; sum += side.z * vec4(t.x, t.y, t.z, 0.0); }
  return sum;
}

// The same, turned out of line with the first and gone before it shrinks to a pattern of dots.
const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
vec4 layer(vec3 w, vec3 n, float wave, float footprint, bool turned) {
  float seen = smoothstep(wave * 0.03, wave * 0.008, footprint);
  if (seen <= 0.0) return vec4(0.0);
  if (!turned) return rough(w, n, wave, footprint) * seen;
  vec4 r = rough(TURN * w, TURN * n, wave, footprint);
  return vec4(r.x, r.yzw * TURN) * seen;
}

// Smooth curves instead of the square steps of a magnified picture.
vec4 smoothTexture(sampler2D map, vec2 uv, float size) {
  vec2 p = uv * size - 0.5; vec2 f = fract(p); p -= f;
  vec2 f2 = f * f; vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0; vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1; vec2 g1 = w2 + w3;
  vec2 a = (p - 0.5 + w1 / g0) / size; vec2 b = (p + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureLod(map, a, 0.0) + g1.x * textureLod(map, vec2(b.x, a.y), 0.0))
       + g1.y * (g0.x * textureLod(map, vec2(a.x, b.y), 0.0) + g1.x * textureLod(map, b, 0.0));
}

// The tile under a place: its colours and heights, and how far it has faded in.
float readTile(vec2 geo, vec2 warp, out vec4 surface, out vec4 height) {
  vec2 g = vec2(geo.y + 180.0, geo.x + 90.0) / 5.0;
  vec2 cell = floor(g); vec2 f = g - cell;
  vec2 slot = mod(cell, ${SLOTS.toFixed(1)});
  vec3 held = uSlot[int(slot.y) * ${String(SLOTS)} + int(slot.x)];
  if (held.z <= 0.0 || abs(held.x - cell.x) > 0.5 || abs(held.y - cell.y) > 0.5) return 0.0;
  vec2 down = vec2(f.x, 1.0 - f.y);
  float s = ${SURFACE_SLOT.toFixed(1)}; float h = ${HEIGHT_SLOT.toFixed(1)}; float n = ${SLOTS.toFixed(1)};
  vec2 at = clamp(down * 500.0 + warp, vec2(-4.0), vec2(504.0));
  surface = smoothTexture(uSurfaceTiles, (slot * s + ${SURFACE_BORDER.toFixed(1)} + at) / (s * n), s * n);
  height = textureLod(uHeightTiles, (slot * h + 8.5 + down * 100.0) / (h * n), 0.0);
  return held.z;
}

float globeMetres(vec2 uv, float lod) {
  float v = textureLod(uHeight, uv, lod).r;
  float up = max(0.0, (v - 0.3765) / 0.6235); float deep = max(0.0, 1.0 - v / 0.3765);
  return up * up * 7000.0 - deep * deep * 9000.0;
}
`;

const MAIN = `
void main() {
  if (uRound > 0.5 && length(vAt) > 1.0) discard;
  vec3 d = normalize(vec3(vAt.x * uHalf.x, uPitch.x + vAt.y * uHalf.y * uPitch.y, vAt.y * uHalf.y * uPitch.x - uPitch.y));
  vec3 o = vec3(0.0, -uPitch.x * uDist, uPitch.y * uDist);
  float b = dot(o, d) + R * d.z;
  float c = dot(o, o) + 2.0 * R * o.z;
  float disc = b * b - c;
  if (disc < 0.0 || b >= 0.0) { outColor = vec4(sky(d, o, b, c), 1.0); return; }
  float t = c / (-b + sqrt(disc));
  vec3 p = o + d * t;
  vec3 up = normalize(vec3(p.xy, R + p.z));
  float footprint = t * uPixel / max(0.08, -dot(d, up));
  vec2 geo; vec3 w = surfaceUnit(p, geo);
  Ground g = readGround(w, geo, footprint);
  vec3 color = shade(g, p, up, d, w, geo, footprint);
  color = addWeather(color, p, up, w, footprint);
  color = addAir(color, p, up, d, t);
  outColor = vec4(pow(clamp(color, 0.0, 1.0), vec3(0.4545)), 1.0);
}`;

export const FRAGMENT_SHADER = HEADER + HELPERS + GROUND_GLSL + WEATHER_GLSL + MAIN;
