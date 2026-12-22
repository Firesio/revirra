/** Names of ruined settlements and landscapes, as the last maps had them. No nations: none are left. */

import { type LatLon, distanceKm, RAD, wrapLon } from "./geo.js";

export interface Settlement extends LatLon {
  readonly name: string;
  /** World region, such as `Western Africa`. */
  readonly region: string;
  readonly population: number;
}

interface Landscape extends LatLon {
  readonly name: string;
  readonly kind: string;
  /** 0 is a sea or a continent, 7 a small feature. */
  readonly rank: number;
}

export interface Names {
  /** Largest first. */
  readonly settlements: readonly Settlement[];
  readonly landscapes: readonly Landscape[];
}

export const NO_NAMES: Names = { settlements: [], landscapes: [] };

function parseRow(row: unknown): { name: string; note: string; lat: number; lon: number; size: number } | null {
  if (!Array.isArray(row)) return null;
  const [name, note, lat, lon, size]: unknown[] = row;
  const ok = typeof name === "string" && typeof note === "string" && typeof lat === "number" && typeof lon === "number" && typeof size === "number";
  return ok ? { name, note, lat, lon, size } : null;
}

function listAt(value: unknown, key: string | number): unknown[] {
  const list: unknown = typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
  return Array.isArray(list) ? list : [];
}

/** `names.web.json` holds each list as columns: names, note indexes, hundredths of a degree and sizes. */
function rowsOf(value: unknown, key: string): unknown[] {
  const columns = listAt(value, key);
  const [names] = columns;
  if (typeof names !== "string") return [];
  const notes = listAt(value, "notes");
  const [notesAt, lats, lons, sizes] = [1, 2, 3, 4].map((i) => listAt(columns, i).map(Number));
  return names.split("\n").map((name, i) => [name, notes[notesAt?.[i] ?? -1], (lats?.[i] ?? NaN) / 100, (lons?.[i] ?? NaN) / 100, sizes?.[i]]);
}

/** Seas and continents, the only names large enough for the whole globe. */
const GREAT_NAMES: readonly (readonly [string, "sea" | "continent", number, number, number])[] = [
  ["Pacific Ocean", "sea", 5, -150, 0], ["Pacific Ocean", "sea", 12, 165, 0], ["Atlantic Ocean", "sea", 28, -45, 0], ["Atlantic Ocean", "sea", -25, -15, 0],
  ["Indian Ocean", "sea", -20, 80, 0], ["Southern Ocean", "sea", -60, 20, 0], ["Southern Ocean", "sea", -60, -120, 0], ["Arctic Ocean", "sea", 82, -20, 0],
  ["Africa", "continent", 6, 20, 0], ["Asia", "continent", 48, 90, 0], ["Europe", "continent", 51, 20, 0], ["North America", "continent", 45, -100, 0],
  ["South America", "continent", -14, -58, 0], ["Australia", "continent", -25, 134, 0], ["Antarctica", "continent", -80, 60, 0],
];

export function parseNames(value: unknown): Names {
  return {
    settlements: rowsOf(value, "places").flatMap((r) => { const p = parseRow(r); return p ? [{ name: p.name, region: p.note, lat: p.lat, lon: p.lon, population: p.size }] : []; }),
    landscapes: [
      ...GREAT_NAMES.map(([name, kind, lat, lon, rank]) => ({ name, kind, lat, lon, rank })),
      ...rowsOf(value, "landscapes").flatMap((r) => { const p = parseRow(r); return p && p.size < 9 ? [{ name: p.name, kind: p.note, lat: p.lat, lon: p.lon, rank: p.size }] : []; }),
    ],
  };
}

const MAX_KM = 1500;

export function nearestSettlement(names: Names, at: LatLon): { place: Settlement; km: number } | null {
  let best: { place: Settlement; km: number } | null = null;
  for (const place of names.settlements) {
    if (Math.abs(place.lat - at.lat) * 111 > (best?.km ?? MAX_KM)) continue;
    const km = distanceKm(place, at);
    if (km < (best?.km ?? MAX_KM)) best = { place, km };
  }
  return best;
}

export function searchSettlements(names: Names, query: string, limit = 6): Settlement[] {
  const plain = (s: string): string => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").replace(/đ/gi, "d").toLowerCase();
  const wanted = plain(query.trim());
  if (wanted.length < 2) return [];
  const starts = names.settlements.filter((s) => plain(s.name).startsWith(wanted));
  const inside = starts.length >= limit ? [] : names.settlements.filter((s) => !starts.includes(s) && plain(s.name).includes(wanted));
  return [...starts, ...inside].slice(0, limit);
}

export interface NameMark extends LatLon {
  readonly text: string;
  readonly kind: "settlement" | "landscape";
  /** Drawn first, and larger. */
  readonly weight: number;
}

/** How small a landscape may be to earn a name at this distance. */
function rankLimit(distKm: number): number {
  if (distKm > 12_000) return 0;
  if (distKm > 4500) return 2;
  if (distKm > 2200) return 3;
  return distKm > 900 ? 5 : 7;
}

function populationLimit(distKm: number): number {
  if (distKm > 9000) return Number.POSITIVE_INFINITY;
  if (distKm > 4000) return 9_000_000;
  if (distKm > 1500) return 2_500_000;
  if (distKm > 600) return 500_000;
  return distKm > 220 ? 60_000 : 0;
}

/** Names worth a try around the middle of the view, most important first. The map drops those that do not fit. */
export function namesNear(names: Names, centre: LatLon, distKm: number, limit: number): NameMark[] {
  const reach = Math.min(75, 8 + distKm / 75);
  const wide = reach / Math.max(0.15, Math.cos(centre.lat * RAD));
  const near = (p: LatLon): boolean => Math.abs(p.lat - centre.lat) < reach && Math.abs(wrapLon(p.lon - centre.lon)) < wide;
  const ranks = rankLimit(distKm); const people = populationLimit(distKm);
  const landscapes = names.landscapes.filter((l) => l.rank <= ranks && distKm > 60 && near(l)).sort((a, b) => a.rank - b.rank)
    .filter((l, i, all) => all.findIndex((other) => other.name === l.name) === i)
    .map((l): NameMark => ({ lat: l.lat, lon: l.lon, text: l.name, kind: "landscape", weight: 1 - l.rank / 10 }));
  const settlements: NameMark[] = [];
  for (const s of names.settlements) {
    if (settlements.length >= limit || s.population < people) break;
    if (near(s)) settlements.push({ lat: s.lat, lon: s.lon, text: s.name, kind: "settlement", weight: Math.min(1, Math.log10(Math.max(10, s.population)) / 7.5) });
  }
  return [...landscapes.slice(0, limit), ...settlements];
}
