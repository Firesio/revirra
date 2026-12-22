/** Facts about a map cell that several layers need to agree on. */

import type { MapHexCell } from "./types.js";

/** Living ground: the same test decides its texture, canopy, name and glow. */
export function isRevivedCell(cell: MapHexCell): boolean {
  return cell.explored && cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55;
}

export function isOpenWater(cell: MapHexCell): boolean {
  return cell.isWater && !cell.fordableRuin;
}

/** Stable pseudo-random value in `0..1` for a cell; `salt` gives independent values. */
export function cellHash(q: number, r: number, salt = 0): number {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

export type CellIndex = ReadonlyMap<string, MapHexCell>;

const INDEX_CACHE = new WeakMap<readonly MapHexCell[], CellIndex>();

export function coordKey(q: number, r: number): string {
  return `${String(q)},${String(r)}`;
}

/** Cells by `(q, r)`. Kept per snapshot, because every layer asks for it on every frame. */
export function cellIndexOf(cells: readonly MapHexCell[]): CellIndex {
  const cached = INDEX_CACHE.get(cells);
  if (cached) return cached;
  const index = new Map(cells.map((c) => [coordKey(c.q, c.r), c]));
  INDEX_CACHE.set(cells, index);
  return index;
}
