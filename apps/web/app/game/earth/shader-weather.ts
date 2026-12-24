/** Storms seen from above: heaps and bands of dust, rain cloud and hot haze, lit from the side of the sun. */

export const WEATHER_GLSL = `
vec3 stormColor(float kind) {
  return kind < 0.5 ? vec3(0.33, 0.185, 0.078) : kind < 1.5 ? vec3(0.125, 0.150, 0.155) : kind < 2.5 ? vec3(0.23, 0.165, 0.085) : vec3(0.25, 0.30, 0.05);
}

// Height and slope of a repeating sheet on the flat, each size turned another way so that no rows show.
vec3 sheet(vec2 at, float wave, float angle, float footprint) {
  float seen = smoothstep(wave * 0.12, wave * 0.02, footprint);
  if (seen <= 0.0) return vec3(0.0);
  float s = sin(angle); float c = cos(angle); mat2 m = mat2(c, s, -s, c);
  vec3 t = textureLod(uNoise, m * at / wave, log2(max(footprint / wave * 256.0, 1.0))).rgb * 2.0 - 1.0;
  return vec3(t.x, t.yz * m) * seen;
}

/** Heaps of cloud, bands wound round the middle of a storm, small curls on both. */
vec3 heaps(vec2 q, float r, float radius, float kind, float footprint) {
  float drift = uTime * radius * 0.0006;
  vec3 wide = sheet(q + drift, radius * 1.9, 0.6, footprint);
  vec2 bent = q + wide.yz * radius * 0.10;
  float turn = kind > 1.5 ? 0.0 : (1.25 - r) * (1.25 - r) * 2.1 + uTime * 0.006;
  float s = sin(turn); float c = cos(turn); mat2 wind = mat2(c, s, -s, c);
  vec3 band = sheet(wind * bent, radius * 0.95, 1.9, footprint); band.yz = band.yz * wind;
  vec3 curl = sheet(wind * bent + drift * 0.7, radius * 0.34, 2.7, footprint); curl.yz = curl.yz * wind;
  vec3 fine = sheet(bent - drift, radius * 0.12, 0.2, footprint);
  return wide * 0.5 + band * 0.7 + curl * 0.42 + fine * 0.2;
}

/** Sheets of dust or rain chasing over the ground, seen from close by. */
float gusts(vec2 q, float kind, float footprint) {
  float speed = kind < 0.5 ? 0.32 : kind < 1.5 ? 0.24 : 0.05;
  // Drawn out along the wind.
  vec2 at = vec2(q.x * 0.42 - uTime * speed * 0.42, q.y + q.x * 0.12);
  vec3 lift = sheet(at * 0.5 + vec2(uTime * 0.02, 0.0), 7.0, 0.3, footprint);
  float a = sheet(at + lift.yz * 0.8, 6.5, 0.0, footprint).x; float b = sheet(at * 1.1 + lift.zy * 0.5 - vec2(uTime * speed * 0.2, 0.0), 2.3, 0.0, footprint).x;
  return smoothstep(-0.12, 0.62, a * 0.8 + b * 0.45 + lift.x * 0.35);
}

vec3 addFront(vec3 color, vec3 p, int i, float day, float footprint) {
  float radius = uFront[i].w; float kind = uFrontKind[i].x; float strength = uFrontKind[i].y;
  vec3 away = p - uFront[i].xyz; float r = length(away) / radius;
  if (r > 1.3) return color;
  vec3 axis = normalize(uFront[i].xyz + vec3(0.0, 0.0, R));
  vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), axis)); vec3 ey = cross(axis, ex);
  vec2 q = vec2(dot(away, ex), dot(away, ey));
  vec3 heap = heaps(q, r, radius, kind, footprint);
  float thick = smoothstep(1.0, 0.25, r - heap.x * 0.55) * strength;
  if (kind > 2.5) {
    // Close by the bank itself is painted over this; from afar the stain is all there is.
    float cover = mix(0.72, 0.3, smoothstep(6.0, 40.0, radius / (uDist * uPixel)));
    return mix(color, stormColor(kind) * (0.8 + heap.x * 0.5) * (day * 1.5 + 0.12), thick * cover);
  }
  vec2 sun = vec2(dot(uSun, ex), dot(uSun, ey)); sun = mix(vec2(-0.7, 0.5), sun / max(0.2, length(sun)), day * 0.6);
  float relief = clamp(1.0 - dot(heap.yz, sun) * 0.9 + heap.x * 0.5, 0.25, 2.1);
  vec3 lit = stormColor(kind) * relief * (day * 1.45 + 0.13);
  float afar = smoothstep(60.0, 420.0, uDist); float close = 1.0 - smoothstep(25.0, 110.0, uDist);
  // Thick in the heaps and thin between them; from inside a storm the ground must stay readable.
  float body = thick * mix(0.36, kind > 1.5 ? 0.62 : 0.93, afar) * mix(1.0, smoothstep(-0.55, 0.4, heap.x), afar * 0.75);
  color *= 1.0 - 0.35 * afar * smoothstep(1.15, 0.5, r - heap.x * 0.55) * strength;
  color = mix(color, lit, body);
  if (close > 0.0) color = mix(color, stormColor(kind) * (day * 1.9 + 0.16), gusts(q, kind, footprint) * close * thick * (kind > 1.5 ? 0.28 : 0.5));
  return color;
}

vec3 addWeather(vec3 color, vec3 p, vec3 up, vec3 w, float footprint) {
  float day = smoothstep(-0.12, 0.2, dot(up, uSun));
  vec3 n = normalize(w);
  for (int i = 0; i < uFronts; i++) color = addFront(color, p, i, day, footprint);
  float veil = smoothstep(1200.0, 6000.0, uDist);
  if (veil > 0.0) {
    vec3 moved = w + vec3(-w.y, w.x, 0.0) * uTime * 0.00004;
    float cloud = rough(moved, n, 5200.0, footprint).x + 0.55 * rough(moved, n, 1500.0, footprint).x;
    color = mix(color, vec3(0.24, 0.21, 0.18) * (day * 1.3 + 0.015), smoothstep(0.12, 0.8, cloud) * 0.55 * veil);
  }
  return color;
}
`;
