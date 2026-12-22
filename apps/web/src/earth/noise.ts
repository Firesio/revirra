/**
 * One small repeating texture of rough ground: height in red, its slope in green and blue.
 * The shader lays it over the real terrain at several sizes, so the land keeps showing
 * detail long after the data has run out, without downloading any.
 */

export const NOISE_SIZE = 256;

function lattice(seed: number, period: number): Float32Array {
  const out = new Float32Array(period * period);
  let state = seed >>> 0;
  for (let i = 0; i < out.length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = (state >>> 8) / 0xffffff;
  }
  return out;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

function addOctave(height: Float32Array, period: number, amplitude: number): void {
  const grid = lattice(period * 7919, period);
  const at = (r: number, c: number): number => grid[(r % period) * period + (c % period)] ?? 0;
  for (let y = 0; y < NOISE_SIZE; y += 1) {
    const v = (y / NOISE_SIZE) * period; const r = Math.floor(v); const fy = fade(v - r);
    for (let x = 0; x < NOISE_SIZE; x += 1) {
      const u = (x / NOISE_SIZE) * period; const c = Math.floor(u); const fx = fade(u - c);
      const north = at(r, c) + (at(r, c + 1) - at(r, c)) * fx;
      const south = at(r + 1, c) + (at(r + 1, c + 1) - at(r + 1, c)) * fx;
      const i = y * NOISE_SIZE + x;
      height[i] = (height[i] ?? 0) + (north + (south - north) * fy - 0.5) * amplitude;
    }
  }
}

export function buildNoise(): Uint8Array {
  const height = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (const [period, amplitude] of [[5, 1], [11, 0.52], [23, 0.27], [47, 0.14], [96, 0.07]] as const) addOctave(height, period, amplitude);
  const out = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const at = (x: number, y: number): number => height[((y + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + ((x + NOISE_SIZE) % NOISE_SIZE)] ?? 0;
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < NOISE_SIZE; y += 1) {
    for (let x = 0; x < NOISE_SIZE; x += 1) {
      const i = (y * NOISE_SIZE + x) * 4;
      out[i] = byte(128 + at(x, y) * 150);
      out[i + 1] = byte(128 + (at(x + 1, y) - at(x - 1, y)) * 1500);
      out[i + 2] = byte(128 + (at(x, y + 1) - at(x, y - 1)) * 1500);
      out[i + 3] = 255;
    }
  }
  return out;
}
