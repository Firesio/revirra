/** The look of the dead planet: what each kind of ground is made of, light, storms and air. */

const MATERIAL = `
struct Ground {
  float metres; vec2 slope; float dry; float water; float coast; float river; float ruin; float heat;
  float grain; float region; float cracks; vec3 bump;
};

Ground readGround(vec3 w, vec2 geo, float footprint) {
  Ground g;
  vec3 n = normalize(w);
  vec4 vast = layer(w, n, 2100.0, footprint, true); vec4 wide = layer(w, n, 410.0, footprint, false);
  // Bent by the larger shapes, so the small picture never shows its own grid.
  vec3 bent = w + rough(w, n, 2100.0, 130.0).yzw * 70.0;
  vec4 broad = layer(bent, n, 83.0, footprint, true); vec4 fine = layer(bent, n, 17.0, footprint, false);
  vec2 uv = vec2(geo.y / 360.0 + 0.5, 0.5 - geo.x / 180.0);
  float px = footprint / 40030.0;
  vec2 bend = vec2(broad.x + fine.x * 0.35, broad.y + fine.z * 0.35);
  float landShare = textureLod(uLand, uv + bend * vec2(0.00016, 0.00032) * (1.0 - uTiles * 0.6), log2(max(px * 4096.0, 1.0))).r;
  // Towards the poles the picture is stretched: read it softer and drop its slopes.
  float pole = 1.0 / max(0.02, cos(geo.x / DEG));
  float heightLod = log2(max(px * 2048.0, 1.0)) + max(0.0, log2(pole) - 1.5);
  vec2 e = vec2(1.0 / 2048.0, 1.0 / 1024.0) * max(1.0, px * 2048.0);
  g.metres = globeMetres(uv, heightLod);
  float across = 40030.0 * e.x * max(0.1, cos(geo.x / DEG)); float tall = 20015.0 * e.y;
  g.slope = vec2(globeMetres(uv + vec2(e.x, 0.0), heightLod) - g.metres, globeMetres(uv - vec2(0.0, e.y), heightLod) - g.metres) / vec2(across, tall);
  g.slope *= smoothstep(16.0, 5.0, pole);
  g.dry = smoothTexture(uDry, uv, 512.0).r;
  g.coast = landShare; g.water = smoothstep(0.56, 0.44, landShare);
  g.river = 0.0; g.ruin = 0.0; g.heat = 0.0;
  if (uTiles > 0.0) {
    vec4 surface; vec4 height;
    float shown = readTile(geo, vec2(broad.y + fine.y * 0.6, broad.z + fine.w * 0.6) * 0.9, surface, height) * uTiles;
    if (shown > 0.0) {
      float edge = clamp(footprint / 1.1, 0.04, 0.5);
      g.water = mix(g.water, smoothstep(0.5 - edge, 0.5 + edge, surface.r), shown);
      g.river = smoothstep(0.3, 0.75, surface.g + fine.x * 0.12) * shown; g.ruin = surface.b * shown; g.heat = surface.a * shown;
      // The sea floor comes from the globe picture: tiles only know the land.
      float solid = shown * (1.0 - g.water);
      g.metres = mix(g.metres, height.r, solid); g.slope = mix(g.slope, height.gb, solid); g.dry = mix(g.dry, height.a, solid);
    }
  }
  float rugged = clamp(length(g.slope) / 55.0, 0.0, 1.0);
  vec4 near = footprint < 0.11 ? layer(w + rough(w, n, 83.0, 5.0).yzw * 4.0, n, 3.7, footprint, true) : vec4(0.0);
  vec4 close = footprint < 0.025 ? layer(w, n, 0.83, footprint, false) : vec4(0.0);
  vec4 tiny = footprint < 0.0063 ? layer(w, n, 0.21, footprint, true) : vec4(0.0);
  g.region = vast.x + wide.x * 0.35;
  g.grain = vast.x * 0.4 + wide.x * 0.2 + broad.x * 0.42 + fine.x * 0.42 + near.x * 0.45 + close.x * 0.42 + tiny.x * 0.35;
  // Dry gullies follow the lines where the small relief crosses its own middle.
  g.cracks = smoothstep(0.075, 0.0, abs(near.x + close.x * 0.25)) * smoothstep(0.16, 0.03, footprint) + 0.7 * smoothstep(0.06, 0.0, abs(fine.x + near.x * 0.2)) * smoothstep(0.7, 0.12, footprint);
  g.bump = wide.yzw * 0.06 + broad.yzw * (0.12 + rugged * 0.3) + fine.yzw * (0.2 + rugged * 0.9) + near.yzw * (0.34 + rugged * 0.8) + close.yzw * (0.36 + rugged * 0.5) + tiny.yzw * 0.3;
  return g;
}

vec3 landColor(Ground g, vec2 geo, float alive) {
  vec3 pan = vec3(0.128, 0.094, 0.066); vec3 desert = vec3(0.235, 0.158, 0.094); vec3 mire = vec3(0.046, 0.044, 0.034);
  vec3 ridge = vec3(0.110, 0.098, 0.090); vec3 ice = vec3(0.40, 0.44, 0.47); vec3 frost = vec3(0.088, 0.086, 0.080);
  float dry = g.dry + g.grain * 0.22;
  vec3 c = mix(mire, pan, smoothstep(0.12, 0.46, dry));
  c = mix(c, desert, smoothstep(0.42, 0.98, dry));
  // Whole regions lean towards rust, sulphur or pale ash.
  c = mix(c, vec3(0.215, 0.098, 0.052), smoothstep(0.10, 0.55, g.region) * 0.55);
  c = mix(c, vec3(0.200, 0.176, 0.080), smoothstep(0.12, 0.50, -g.region) * smoothstep(0.25, 0.6, dry) * 0.5);
  c = mix(c, ridge, smoothstep(700.0, 2400.0, g.metres + g.grain * 700.0) * 0.8);
  c = mix(c, frost, smoothstep(54.0, 66.0, geo.x + g.grain * 5.0) * 0.75);
  c = mix(c, ice, max(smoothstep(-62.0, -68.0, geo.x), smoothstep(3900.0, 5000.0, g.metres + g.grain * 900.0)));
  c *= clamp(1.0 + g.grain * 0.95, 0.35, 1.9);
  c = mix(c, vec3(0.175, 0.066, 0.030), smoothstep(0.16, 0.55, g.grain) * 0.4 * (1.0 - g.dry * 0.6));
  c = mix(c, vec3(0.034, 0.032, 0.033), smoothstep(0.14, 0.5, -g.grain) * 0.45);
  c = mix(c, vec3(0.082, 0.082, 0.088) * (1.0 + g.grain * 1.3), clamp(g.ruin, 0.0, 1.0) * 0.85);
  c = mix(c, vec3(0.036, 0.028, 0.026), smoothstep(0.3, 0.8, g.heat) * 0.6);
  c += vec3(0.85, 0.20, 0.03) * smoothstep(0.55, 0.95, g.heat) * smoothstep(0.32, 0.5, g.grain) * 0.35;
  c *= 1.0 - 0.42 * min(1.0, g.cracks) * (1.0 - alive * 0.7);
  vec3 green = mix(vec3(0.030, 0.062, 0.020), vec3(0.052, 0.105, 0.030), clamp(0.5 + g.grain, 0.0, 1.0));
  return mix(c, green, smoothstep(0.3, 0.85, alive + g.grain * 0.45));
}

vec3 seaColor(Ground g) {
  vec3 deep = vec3(0.0045, 0.010, 0.0135); vec3 shelf = vec3(0.013, 0.024, 0.022); vec3 scum = vec3(0.066, 0.058, 0.024);
  vec3 c = mix(shelf, deep, smoothstep(-20.0, -1800.0, g.metres + g.grain * 300.0));
  return mix(c, scum, smoothstep(0.10, 0.55, g.coast) * smoothstep(0.0, 0.5, g.grain + 0.1) * 0.6);
}

vec4 readChart(vec3 p, float grain) {
  vec2 at = (p.xy - uGround.xy) / uGround.z;
  if (uGround.w <= 0.0 || max(abs(at.x), abs(at.y)) > 0.98) return vec4(0.0);
  return texture(uChart, vec2(at.x, -at.y) * 0.5 + 0.5 + grain * 0.0035) * uGround.w;
}
`;

const LIGHT = `
vec3 shade(Ground g, vec3 p, vec3 up, vec3 d, vec3 w, vec2 geo, float footprint) {
  vec4 chart = readChart(p, g.grain);
  float far = smoothstep(40.0, 2500.0, uDist);
  vec3 east = normalize(cross(vec3(0.0, uPlace.y, uPlace.x), up)); vec3 north = cross(up, east);
  float lon = uPlace.z / DEG;
  vec3 bump = vec3(dot(g.bump, vec3(-sin(lon), cos(lon), 0.0)),
    dot(g.bump, vec3(-uPlace.x * cos(lon), -uPlace.x * sin(lon), uPlace.y)),
    dot(g.bump, vec3(uPlace.y * cos(lon), uPlace.y * sin(lon), uPlace.x)));
  float land = 1.0 - g.water;
  vec2 slope = g.slope * mix(0.009, 0.018, far) * land;
  slope /= 1.0 + length(slope) * 0.35;
  vec3 n = normalize(up - east * slope.x - north * slope.y - (bump - up * dot(bump, up)) * mix(1.5, 0.8, far) * land);
  vec3 color = mix(landColor(g, geo, chart.g), seaColor(g), g.water);
  color = mix(color, vec3(0.040, 0.037, 0.018), g.river * land * 0.85);
  float high = dot(up, uSun);
  float day = smoothstep(-0.12, 0.16, high);
  // Near the ground a low, steady side light keeps the shapes readable at noon and at night.
  vec3 lamp = normalize(mix(normalize(uSun + up * 0.2), normalize(-east * 0.68 + north * 0.46 + up * 0.52), 0.72 * (1.0 - far)));
  float direct = max(0.0, dot(n, lamp)) * mix(1.35, 1.0, far);
  vec3 sun = mix(vec3(2.3, 1.02, 0.44), vec3(2.35, 2.12, 1.84), smoothstep(0.02, 0.35, high));
  vec3 night = mix(vec3(0.27, 0.32, 0.46), vec3(1.05, 1.25, 1.65), 1.0 - far) * (0.25 + 0.9 * direct);
  vec3 lit = color * (sun * direct + vec3(0.20, 0.205, 0.22)) * day + color * night * (1.0 - day);
  vec3 mirror = reflect(d, normalize(up + bump * 0.05));
  lit += vec3(0.9, 0.62, 0.34) * pow(max(0.0, dot(mirror, uSun)), 46.0) * g.water * day * 0.34;
  // Moonlight on the water, so an ocean at night is not an empty screen.
  lit += vec3(0.0045, 0.0085, 0.0145) * (1.0 + g.grain * 0.9) * g.water * (1.0 - day);
  lit += vec3(0.002, 0.008, 0.002) * chart.g;
  // Ground nobody surveyed keeps its shape, but lies grey under drifting haze.
  float unseen = (1.0 - chart.r) * uGround.w * land;
  float drift = layer(w + vec3(uTime * 0.012, uTime * 0.007, 0.0), normalize(w), 26.0, footprint, false).x;
  lit = mix(lit, vec3(dot(lit, vec3(0.3, 0.55, 0.15))) * vec3(0.80, 0.77, 0.75), unseen * 0.42);
  vec3 haze = vec3(0.070, 0.063, 0.057) * (day * 1.2 + 0.18);
  return mix(lit, haze, unseen * clamp(0.22 + drift * 0.5, 0.04, 0.5));
}
`;

const AIR = `
vec3 stormColor(float kind, float thick, float day) {
  vec3 c = kind < 0.5 ? vec3(0.30, 0.165, 0.068) : kind < 1.5 ? vec3(0.085, 0.105, 0.108) : vec3(0.21, 0.16, 0.08);
  return c * (0.55 + 0.6 * thick) * (day * 1.5 + 0.12);
}

vec3 addWeather(vec3 color, vec3 p, vec3 up, vec3 w, float footprint) {
  float day = smoothstep(-0.12, 0.2, dot(up, uSun));
  vec3 n = normalize(w);
  for (int i = 0; i < uFronts; i++) {
    vec3 q = p - uFront[i].xyz; float r = length(q) / uFront[i].w;
    if (r > 1.25) continue;
    float turn = uFrontKind[i].x > 1.5 ? 0.0 : (1.4 - r) * 2.2 + uTime * 0.01;
    float s = sin(turn); float c = cos(turn);
    vec3 axis = normalize(uFront[i].xyz + vec3(0.0, 0.0, R));
    vec3 spun = q * c + cross(axis, q) * s;
    float cloud = rough(spun + axis * R, n, uFront[i].w * 1.4, footprint).x + 0.45 * rough(spun + axis * R, n, uFront[i].w * 0.33, footprint).x;
    float thick = smoothstep(1.08, 0.45, r - cloud * 0.42) * uFrontKind[i].y;
    // From inside a storm the ground must stay readable.
    float cover = mix(0.42, 0.86, smoothstep(60.0, 700.0, uDist));
    color = mix(color, stormColor(uFrontKind[i].x, 0.5 + cloud, day), thick * cover);
  }
  float veil = smoothstep(1200.0, 6000.0, uDist);
  if (veil > 0.0) {
    vec3 moved = w + vec3(-w.y, w.x, 0.0) * uTime * 0.00004;
    float cloud = rough(moved, n, 5200.0, footprint).x + 0.55 * rough(moved, n, 1500.0, footprint).x;
    color = mix(color, vec3(0.24, 0.21, 0.18) * (day * 1.3 + 0.015), smoothstep(0.12, 0.8, cloud) * 0.55 * veil);
  }
  return color;
}

vec3 addAir(vec3 color, vec3 p, vec3 up, vec3 d, float t) {
  float day = smoothstep(-0.2, 0.25, dot(up, uSun));
  vec3 air = mix(vec3(0.010, 0.014, 0.024), vec3(0.24, 0.175, 0.118), day);
  float rim = pow(1.0 - max(0.0, -dot(d, up)), 4.0);
  float lean = uPitch.x * uPitch.x;
  float thick = mix(rim * 0.8, 1.0 - exp(-max(0.0, t - uDist * 1.05) / (90.0 + uDist * 2.2)), lean);
  return mix(color, air, clamp(thick, 0.0, 0.93));
}

vec3 sky(vec3 d, vec3 o, float b, float c) {
  vec3 centre = o + vec3(0.0, 0.0, R);
  vec3 closest = centre + d * max(0.0, -b);
  float height = max(0.0, length(closest) - R);
  float day = smoothstep(-0.25, 0.25, dot(normalize(closest), uSun));
  float scale = mix(75.0, 28.0, uPitch.x);
  vec3 air = mix(vec3(0.016, 0.022, 0.036), vec3(0.27, 0.18, 0.11), day);
  vec3 color = air * exp(-height / scale) * mix(0.75, 1.0, uPitch.x);
  vec2 at = vec2(atan(d.x, -d.z), d.y) * 95.0;
  vec2 star = floor(at);
  float spark = fract(sin(dot(star, vec2(12.9898, 78.233))) * 43758.5453);
  float size = 95.0 * uPixel * 1.1;
  color += vec3(0.75, 0.8, 0.9) * step(0.93, spark) * fract(spark * 971.0) * smoothstep(size, size * 0.3, length(at - star - 0.5)) * (1.0 - exp(-height / 200.0)) * (1.0 - uRound);
  return pow(clamp(color, 0.0, 1.0), vec3(0.4545));
}
`;

export const GROUND_GLSL = MATERIAL + LIGHT + AIR;
