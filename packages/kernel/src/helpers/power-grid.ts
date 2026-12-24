/**
 * Where current reaches. A mast (`power_line`) feeds its own cell and the ground beside it, and hangs on every
 * mast within its span; masts that hang together are one grid and one bus. This is the only home of that rule.
 */

import type { CatalogueData, H3Index, HexCell, StructureInstance, WorldState } from "../types/index";
import { haversineKm } from "./hex-math";
import { areOpenToEachOther } from "./state-utils";

export interface PowerGrid {
  /** The mast that stood first comes first. */
  readonly masts: readonly StructureInstance[];
  /** Every fed cell with the mast that feeds it; no cell hangs on two grids. */
  readonly fedBy: ReadonlyMap<H3Index, StructureInstance>;
}

export interface GridWire {
  readonly from: StructureInstance;
  readonly to: StructureInstance;
}

/** A cell with masts on it. */
interface Site {
  readonly cell: HexCell;
  readonly masts: readonly [StructureInstance, ...StructureInstance[]];
  readonly spanKm: number;
}

/** Everything built, by cell, and the masts among it in the order they were raised. */
interface Layout {
  readonly state: WorldState;
  readonly standing: ReadonlyMap<H3Index, readonly StructureInstance[]>;
  readonly sites: ReadonlyMap<H3Index, Site>;
}

/** A little more latitude than a kilometre has: a cheap first sieve. */
const DEG_PER_KM = 1 / 110;

function spanKmOf(s: StructureInstance, catalogue: CatalogueData): number {
  const line = catalogue.designs[s.template]?.channels.find((c) => c.type === "PowerLine");
  return line?.type === "PowerLine" && s.status === "OPERATIONAL" ? line.spanKm : 0;
}

function layOut(state: WorldState, catalogue: CatalogueData): Layout {
  const standing = new Map<H3Index, StructureInstance[]>();
  const sites = new Map<H3Index, Site>();
  for (const s of Object.values(state.structures)) {
    const here = standing.get(s.h3Index) ?? [];
    here.push(s);
    standing.set(s.h3Index, here);
    const cell = state.cells[s.h3Index];
    const spanKm = spanKmOf(s, catalogue);
    if (!cell || spanKm <= 0) continue;
    const known = sites.get(s.h3Index);
    sites.set(s.h3Index, known ? { ...known, masts: [...known.masts, s], spanKm: Math.max(known.spanKm, spanKm) } : { cell, masts: [s], spanKm });
  }
  return { state, standing, sites };
}

/** Two owners share current unless one of them locked the other out; a lock keeps nobody out for good. */
function areOpen(a: readonly StructureInstance[], b: readonly StructureInstance[]): boolean {
  return a.some((x) => b.some((y) => areOpenToEachOther(x, y)));
}

const kmBetween = (a: Site, b: Site): number => haversineKm(a.cell.lat, a.cell.lon, b.cell.lat, b.cell.lon);

function hangsOn(a: Site, b: Site): boolean {
  const spanKm = Math.min(a.spanKm, b.spanKm);
  if (Math.abs(a.cell.lat - b.cell.lat) > spanKm * DEG_PER_KM) return false;
  return kmBetween(a, b) <= spanKm && areOpen(a.masts, b.masts);
}

/** A mast on the cell feeds it; otherwise the first one raised beside it does, unless all that stands here is locked to it. */
function feederOf(layout: Layout, h3Index: H3Index): Site | undefined {
  const own = layout.sites.get(h3Index);
  if (own) return own;
  const cell = layout.state.cells[h3Index];
  if (!cell || (cell.isWater && !cell.fordableRuin)) return undefined;
  const here = layout.standing.get(h3Index) ?? [];
  const beside = new Set(cell.neighbors);
  return [...layout.sites.values()].find((site) => beside.has(site.cell.h3Index) && (here.length === 0 || areOpen(site.masts, here)));
}

function gridFrom(layout: Layout, first: Site): PowerGrid {
  const reached = new Set([first]);
  for (const site of reached) {
    for (const other of layout.sites.values()) if (!reached.has(other) && hangsOn(site, other)) reached.add(other);
  }
  const inOrder = [...layout.sites.values()].filter((site) => reached.has(site));
  const fedBy = new Map<H3Index, StructureInstance>();
  for (const site of inOrder) fedBy.set(site.cell.h3Index, site.masts[0]);
  for (const site of inOrder) {
    for (const h3 of site.cell.neighbors) if (!fedBy.has(h3) && feederOf(layout, h3) === site) fedBy.set(h3, site.masts[0]);
  }
  return { masts: inOrder.flatMap((site) => site.masts), fedBy };
}

/** Every grid of the world. */
export function gridsOf(state: WorldState, catalogue: CatalogueData): PowerGrid[] {
  const layout = layOut(state, catalogue);
  const grids: PowerGrid[] = [];
  for (const site of layout.sites.values()) {
    if (grids.every((grid) => !grid.masts.includes(site.masts[0]))) grids.push(gridFrom(layout, site));
  }
  return grids;
}

/** The grid that feeds this cell. */
export function gridAt(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): PowerGrid | undefined {
  const layout = layOut(state, catalogue);
  const feeder = feederOf(layout, h3Index);
  return feeder && gridFrom(layout, feeder);
}

/** The cells that share one bus with this one, itself first; off the grid a cell is alone. */
export function cellsOnBus(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): readonly H3Index[] {
  const fed = gridAt(state, h3Index, catalogue)?.fedBy.keys() ?? [];
  return [...new Set([h3Index, ...fed])];
}

/** The wires one sees: each mast to the nearest one hung before it. */
export function wiresOf(state: WorldState, catalogue: CatalogueData): GridWire[] {
  const wires: GridWire[] = [];
  const waiting = new Map<Site, { readonly from?: Site; readonly km: number }>();
  for (const site of layOut(state, catalogue).sites.values()) waiting.set(site, { km: Number.POSITIVE_INFINITY });
  while (waiting.size > 0) {
    const [next, held] = [...waiting].reduce((a, b) => (b[1].km < a[1].km ? b : a));
    if (held.from) wires.push({ from: held.from.masts[0], to: next.masts[0] });
    waiting.delete(next);
    for (const [other, { km }] of waiting) {
      if (hangsOn(next, other) && kmBetween(next, other) < km) waiting.set(other, { from: next, km: kmBetween(next, other) });
    }
  }
  return wires;
}
