export interface PrngResult<T> {
  readonly value: T;
  readonly nextState: number;
}

export function normalizeSeed(seed: number): number {
  const normalized = seed >>> 0;
  return normalized === 0 ? 0x9e3779b9 : normalized;
}

export function nextFloat(rngState: number): PrngResult<number> {
  const next = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: next };
}

export function nextInt(
  rngState: number,
  minInclusive: number,
  maxInclusive: number,
): PrngResult<number> {
  if (maxInclusive <= minInclusive) {
    return { value: minInclusive, nextState: rngState };
  }
  const span = maxInclusive - minInclusive + 1;
  const roll = nextFloat(rngState);
  return {
    value: minInclusive + Math.floor(roll.value * span),
    nextState: roll.nextState,
  };
}

export function nextChance(
  rngState: number,
  probability: number,
): PrngResult<boolean> {
  const roll = nextFloat(rngState);
  return {
    value: roll.value < probability,
    nextState: roll.nextState,
  };
}

export function nextSignedNoise(
  rngState: number,
  amplitude: number,
): PrngResult<number> {
  const r1 = nextFloat(rngState);
  const r2 = nextFloat(r1.nextState);
  const triangular = (r1.value + r2.value - 1) * amplitude;
  return { value: triangular, nextState: r2.nextState };
}
