/**
 * Acid fog as a body of vapour: a ray goes through it step by step, gathers what the droplets
 * scatter and loses what they swallow. Lengths are kilometres in the axes of the view.
 */

export const FOG_NOISE_SIZE = 64;

/** One slice of a block of noise that repeats in all directions: big lumps, medium lumps, fine curls. */
export const FOG_NOISE_SHADER = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 outColor;
uniform float uSlice;

vec3 hash(vec3 p, float period) {
  p = mod(p, period);
  uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = q.x ^ q.y ^ q.z;
  return vec3(n * uvec3(1597334673u, 3812015801u, 2798796415u)) / 4294967295.0;
}

float swell(vec3 p, float period) {
  p *= period; vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int c = 0; c < 8; c++) {
    vec3 o = vec3(float(c & 1), float((c >> 1) & 1), float(c >> 2));
    vec3 w = mix(1.0 - u, u, o);
    sum += w.x * w.y * w.z * dot(hash(i + o, period) * 2.0 - 1.0, f - o);
  }
  return sum;
}

/** Round heads, as on a cauliflower: 1 in the middle of each, 0 in the clefts. */
float heads(vec3 p, float period) {
  p *= period; vec3 i = floor(p); vec3 f = fract(p);
  float near = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + hash(i + o, period) - f;
    near = min(near, dot(r, r));
  }
  return 1.0 - min(1.0, sqrt(near));
}

void main() {
  vec3 p = vec3(vAt * 0.5 + 0.5, uSlice);
  float low = 0.5 + 0.9 * (swell(p, 4.0) + 0.5 * swell(p, 8.0) + 0.25 * swell(p, 16.0));
  float round1 = heads(p, 4.0) * 0.62 + heads(p, 8.0) * 0.26 + heads(p, 16.0) * 0.12;
  float round2 = heads(p, 8.0) * 0.6 + heads(p, 16.0) * 0.4;
  outColor = vec4(clamp(mix(low, round1 * 1.25, 0.6), 0.0, 1.0), low, round2, 1.0);
}`;

/** So many patches of living ground at most thin one bank in the picture. */
export const FOG_COVERS = 12;

const HEADER = `#version 300 es
#define COVERS ${String(FOG_COVERS)}
precision highp float;
precision highp sampler3D;
in vec2 vAt;
out vec4 outColor;
uniform vec2 uHalf;      // half the screen over the focal length
uniform vec2 uPitch;     // sine, cosine
uniform float uDist;
uniform vec3 uSun;       // towards the sun, in local axes
uniform float uTime;     // seconds
uniform vec4 uBank;      // middle and radius
uniform vec4 uCourse;    // east and north it goes, height of the bank, seed
uniform float uSteps;
uniform sampler3D uNoise;
uniform vec3 uCover[COVERS]; // living ground: middle, and how much its plants catch
uniform int uCovers;
uniform sampler2D uLie;    // how much of the bank lies over the ground: all of it in the low, none where the land stands above it
uniform vec3 uLand;        // middle of that picture, and half its width
const float R = 6371.0;
`;

const BODY = `
// The noise lies on a grid: turned out of line with the view, no edge of it shows.
const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);

float heightOf(vec3 p) { return p.z + dot(p.xy, p.xy) / (2.0 * R); }

/** Thickness of the vapour at a place: 0 in clear air. \`fine\` adds the small curls, which light does not need. */
float vapour(vec3 p, bool fine) {
  float top = uCourse.z;
  float h = heightOf(p) / top;
  if (h < 0.0 || h > 1.0) return 0.0;
  vec2 q = p.xy - uBank.xy;
  float along = dot(q, uCourse.xy) / uBank.w; float beside = dot(q, vec2(-uCourse.y, uCourse.x)) / uBank.w;
  // It wells up from below and streams forward through its own front, so it never stands still.
  vec3 flow = vec3(uCourse.xy * uTime * 0.045, uTime * 0.03);
  vec3 at = TURN * (vec3(q, heightOf(p) * 1.5 + uCourse.w) - flow);
  vec3 far = texture(uNoise, at / 9.0).rgb;
  vec3 low = texture(uNoise, at / 3.6 + far.g * 0.12).rgb;
  // Steep and swollen where it advances, torn into trails behind.
  float reach = length(vec2(along * (along > 0.0 ? 1.03 : 0.9), beside));
  float ragged = reach + (far.g - 0.5) * mix(0.5, 0.95, smoothstep(0.2, -0.9, along));
  float cover = smoothstep(1.16, mix(0.78, 0.35, smoothstep(0.3, -0.9, along)), ragged);
  if (cover <= 0.0) return 0.0;
  float crest = 0.2 + 0.8 * cover * smoothstep(0.2, 0.75, far.r) + 0.12 * smoothstep(0.35, 0.85, along);
  float shape = smoothstep(0.0, 0.05, h) * smoothstep(crest, crest * 0.35, h);
  float d = low.r * 1.15 + shape * 0.42 - (1.14 - cover * 0.56);
  // A thin haze creeps along the ground between and around the heaps.
  float creep = cover * smoothstep(0.32, 0.0, h) * smoothstep(0.0, 0.03, h) * (0.02 + 0.10 * low.g);
  if (!fine || d <= 0.0) return max(0.0, d) * shape + creep;
  vec3 curl = texture(uNoise, at / 1.1 + vec3(0.0, 0.0, uTime * 0.02) + low.g * 0.2).rgb;
  float wisp = mix(1.0 - curl.b, curl.b, smoothstep(0.1, 0.5, h));
  d -= wisp * 0.3 * (1.0 - smoothstep(0.15, 0.6, d));
  return max(0.0, d) * shape + creep;
}

/** What living ground upwind has left of the vapour here: the same law as in the kernel, with soft edges. */
float leftOver(vec2 at) {
  float caught = 0.0;
  for (int i = 0; i < uCovers; i++) {
    vec2 q = at - uCover[i].xy;
    float past = smoothstep(-1.3, 1.3, dot(q, uCourse.xy)); float beside = abs(dot(q, vec2(-uCourse.y, uCourse.x)));
    caught += uCover[i].z * past * smoothstep(1.7, 0.6, beside);
  }
  return exp(-caught);
}

/** Vapour is heavy: it runs round the high ground. */
float lie(vec2 at) { return smoothstep(0.0, 0.55, texture(uLie, (at - uLand.xy) / uLand.z * 0.5 + 0.5).r); }

float grain(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))); }

/** Where the ray is under the lid of the bank and above the ground, and near enough to its middle. */
bool span(vec3 o, vec3 d, out float from, out float to) {
  float b = dot(o, d) + R * d.z; float c = dot(o, o) + 2.0 * R * o.z;
  float lid = uCourse.z; float over = c - lid * (2.0 * R + lid);
  float disc = b * b - over;
  if (disc < 0.0) return false;
  float root = sqrt(disc);
  from = max(0.0, over / (-b + root)); to = -b + root;
  float ground = b * b - c;
  if (ground >= 0.0 && b < 0.0) to = c / (-b + sqrt(ground));
  vec2 q = o.xy - uBank.xy; float a = dot(d.xy, d.xy); float half_ = dot(q, d.xy);
  float wide = uBank.w * 1.3; float round_ = dot(q, q) - wide * wide;
  if (a < 1e-6) return round_ < 0.0;
  float inside = half_ * half_ - a * round_;
  if (inside <= 0.0) return false;
  from = max(from, (-half_ - sqrt(inside)) / a); to = min(to, (-half_ + sqrt(inside)) / a);
  return to > from;
}

void main() {
  vec3 d = normalize(vec3(vAt.x * uHalf.x, uPitch.x + vAt.y * uHalf.y * uPitch.y, vAt.y * uHalf.y * uPitch.x - uPitch.y));
  vec3 o = vec3(0.0, -uPitch.x * uDist, uPitch.y * uDist);
  float from; float to;
  if (!span(o, d, from, to)) { outColor = vec4(0.0); return; }
  float day = smoothstep(-0.1, 0.18, uSun.z); float dusk = smoothstep(0.35, 0.02, uSun.z) * day;
  // Light from the side shows the heaps; straight from above they would look flat.
  vec3 lamp = normalize(mix(vec3(-0.62, 0.42, 0.5), vec3(uSun.xy, max(uSun.z * 0.6, 0.22)) + vec3(-0.45, 0.2, 0.0), day));
  vec3 beam = mix(vec3(0.24, 0.32, 0.40), mix(vec3(1.32, 1.22, 0.92), vec3(1.4, 0.72, 0.34), dusk), day);
  vec3 above = mix(vec3(0.045, 0.062, 0.075), vec3(0.15, 0.17, 0.15), day);
  float towards = dot(d, lamp);
  float halo = 0.72 + 0.55 * pow(max(0.0, towards), 6.0) + 0.18 * towards * towards;
  float size = (to - from) / uSteps; float t = from + size * grain(gl_FragCoord.xy);
  float through = 1.0; vec3 light = vec3(0.0);
  for (float i = 0.0; i < uSteps; i += 1.0) {
    vec3 p = o + d * t; t += size;
    float thick = vapour(p, true);
    if (thick > 0.0) thick *= lie(p.xy);
    if (uCovers > 0) thick *= leftOver(p.xy);
    if (thick <= 0.004) continue;
    float shade = 0.0; float hop = uCourse.z * 0.16;
    for (int s = 1; s <= 4; s++) { shade += vapour(p + lamp * hop * float(s) * 0.8, false) * hop; hop *= 1.35; }
    float h = clamp(heightOf(p) / uCourse.z, 0.0, 1.0);
    float lit = exp(-shade * 20.0) * 0.86 + exp(-shade * 4.0) * 0.16;
    float powder = 1.0 - 0.6 * exp(-thick * 9.0);
    // Pale where thin and high, sick yellow-green in the depth; it glimmers a little by itself.
    vec3 body = mix(vec3(0.36, 0.42, 0.05), vec3(0.74, 0.74, 0.36), smoothstep(0.1, 0.75, h) * 0.6 + 0.4 * lit);
    vec3 glimmer = vec3(0.055, 0.085, 0.006) * smoothstep(0.7, 0.0, h) * (1.0 - 0.75 * day) * (0.5 + thick);
    vec3 gain = body * (beam * lit * powder * halo + above * (0.35 + 0.65 * h)) + glimmer;
    float kept = exp(-thick * size * 15.0);
    light += through * (1.0 - kept) * gain;
    through *= kept;
    if (through < 0.02) { through = 0.0; break; }
  }
  // What the bank keeps from the ground: its shadow lies beside it and gives it height.
  vec3 floor_ = o + d * to; float dark = 0.0;
  if (through > 0.02 && heightOf(floor_) < 0.02) {
    float hop = uCourse.z * 0.2;
    for (float s = 0.2 + grain(gl_FragCoord.yx); s < 6.0; s += 1.0) dark += vapour(floor_ + lamp * hop * s, false) * hop;
    through *= mix(1.0, exp(-dark * 5.0), mix(0.25, 0.46, day));
  }
  float alpha = 1.0 - through;
  if (alpha < 0.003) { outColor = vec4(0.0); return; }
  outColor = vec4(pow(clamp(light / alpha, 0.0, 1.0), vec3(0.4545)) * alpha, alpha);
}`;

export const FOG_SHADER = HEADER + BODY;
