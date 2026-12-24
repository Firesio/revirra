/**
 * Whose air is filtered, how well and by which tower. A powered `filter_tower` holds a field over its own cell and those
 * beside it. Two fields within its span join over the ground between them, three close the ground they stand around, and
 * where fields lie over each other they add up. This is the only home of that rule; territory is read off it.
 */

import type { AirFilterChannelSpec, CatalogueData, CellFilter, H3Index, HexCell, StructureInstance, WorldState } from "../types/index";
import { CELL_RADIUS_KM, KM_PER_DEG } from "./hex-math";
import { areOpenToEachOther } from "./state-utils";

/** A place on a flat sheet laid under one tower, in kilometres. */
interface Point {
  readonly x: number;
  readonly y: number;
}

interface Tower {
  readonly s: StructureInstance;
  readonly cell: HexCell;
  readonly spec: AirFilterChannelSpec;
  readonly strength: number;
}

export interface FieldLink {
  readonly from: StructureInstance;
  readonly to: StructureInstance;
}

export function airFilterOf(s: StructureInstance, catalogue: CatalogueData): AirFilterChannelSpec | undefined {
  const channel = catalogue.designs[s.template]?.channels.find((c) => c.type === "AirFilter");
  return channel?.type === "AirFilter" ? channel : undefined;
}

function towersOf(state: WorldState, catalogue: CatalogueData): Tower[] {
  return Object.values(state.structures).flatMap((s) => {
    const spec = airFilterOf(s, catalogue);
    const cell = state.cells[s.h3Index];
    const strength = s.fieldStrength ?? 0;
    return spec && cell && s.status === "OPERATIONAL" && strength > 0 ? [{ s, cell, spec, strength }] : [];
  });
}

/** Where `at` lies as seen from `origin`. */
function sheet(origin: HexCell, at: HexCell): Point {
  const eastDeg = ((at.lon - origin.lon + 540) % 360) - 180;
  return { x: eastDeg * KM_PER_DEG * Math.cos((origin.lat * Math.PI) / 180), y: (at.lat - origin.lat) * KM_PER_DEG };
}

const kmBetween = (a: HexCell, b: HexCell): number => {
  const { x, y } = sheet(a, b);
  return Math.hypot(x, y);
};

const areLinked = (a: Tower, b: Tower): boolean =>
  a.s.h3Index !== b.s.h3Index && kmBetween(a.cell, b.cell) <= Math.min(a.spec.spanKm, b.spec.spanKm) && areOpenToEachOther(a.s, b.s);

function linksAmong(towers: readonly Tower[]): (readonly [Tower, Tower])[] {
  return towers.flatMap((a, i) => towers.slice(i + 1).flatMap((b) => (areLinked(a, b) ? [[a, b] as const] : [])));
}

/** Three towers that all hang together. */
function trianglesAmong(links: readonly (readonly [Tower, Tower])[]): (readonly [Tower, Tower, Tower])[] {
  const has = (a: Tower, b: Tower): boolean => links.some(([x, y]) => x === a && y === b);
  return links.flatMap(([a, b]) => links.flatMap(([from, c]) => (from === b && has(a, c) ? [[a, b, c] as const] : [])));
}

function kmToSegment(p: Point, end: Point): number {
  const along = Math.max(0, Math.min(1, (p.x * end.x + p.y * end.y) / (end.x ** 2 + end.y ** 2)));
  return Math.hypot(p.x - along * end.x, p.y - along * end.y);
}

const cross = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function isInside(p: Point, b: Point, c: Point): boolean {
  const a = { x: 0, y: 0 };
  const sides = [cross(a, b, p), cross(b, c, p), cross(c, a, p)];
  return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

/** The ground two or three joined fields close between them. */
function closedBy([a, ...others]: readonly [Tower, Tower, Tower?], cell: HexCell): boolean {
  const p = sheet(a.cell, cell);
  const [b, c] = others.flatMap((t) => (t ? [sheet(a.cell, t.cell)] : []));
  if (!b) return false;
  return c ? isInside(p, b, c) : kmToSegment(p, b) <= CELL_RADIUS_KM;
}

/** Of several fields over one cell the stronger and nearer one counts as its keeper. */
function keeperOf(towers: readonly Tower[], cell: HexCell): Tower | undefined {
  const pull = (t: Tower): number => t.strength / (kmBetween(t.cell, cell) + CELL_RADIUS_KM);
  return towers.reduce<Tower | undefined>((best, t) => (best && pull(best) >= pull(t) ? best : t), undefined);
}

function laidBy(towers: readonly Tower[], loads: number, perKm: number, cell: HexCell): CellFilter | undefined {
  const keeper = keeperOf(towers, cell);
  return keeper && { perKm: loads * perKm, strength: Math.min(1, loads), structureId: keeper.s.structureId };
}

/** Every filtered cell. */
export function filteredCells(state: WorldState, catalogue: CatalogueData): Map<H3Index, CellFilter> {
  const towers = towersOf(state, catalogue);
  const fields = new Map<H3Index, CellFilter>();
  const above = new Map<H3Index, Tower[]>();
  for (const t of towers) for (const h3 of [t.cell.h3Index, ...t.cell.neighbors]) above.set(h3, [...(above.get(h3) ?? []), t]);
  const lay = (h3: H3Index, by: readonly Tower[], loads: number): void => {
    const cell = state.cells[h3];
    const field = cell && laidBy(by, loads, by[0]?.spec.acidPerKm ?? 0, cell);
    if (field) fields.set(h3, field);
  };
  for (const [h3, by] of above) lay(h3, by, by.reduce((sum, t) => sum + t.strength, 0));
  const links = linksAmong(towers);
  const between = [...links, ...trianglesAmong(links)];
  if (between.length === 0) return fields;
  for (const cell of Object.values(state.cells)) {
    if (above.has(cell.h3Index)) continue;
    for (const group of between) {
      const weakest = Math.min(...group.map((t) => t.strength));
      if (weakest > (fields.get(cell.h3Index)?.strength ?? 0) && closedBy(group, cell)) lay(cell.h3Index, group, weakest);
    }
  }
  return fields;
}

/** Which towers hold a joint field. */
export function fieldLinks(state: WorldState, catalogue: CatalogueData): FieldLink[] {
  return linksAmong(towersOf(state, catalogue)).map(([a, b]) => ({ from: a.s, to: b.s }));
}

/** Share of dust and droplets still in the air over a cell when a front stands over the whole land; 1 where nothing filters. */
export function dustLeftAt(cell: Pick<HexCell, "filter"> | undefined): number {
  return Math.exp(-(cell?.filter?.perKm ?? 0) * CELL_RADIUS_KM);
}
