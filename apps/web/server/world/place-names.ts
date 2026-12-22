/** Names from the maps of 2027: the settlement nearest to a point, for telemetry and for landings. */

import { bearingDegrees, formatCompassDirection } from "@revirra/kernel";
import type { AssetsBinding } from "../cf-types.ts";
import { isRecord, parseJson } from "../util.ts";
import { cellCentre, distanceKm, type LatLon } from "./earth-grid.ts";

export interface Settlement extends LatLon {
  readonly name: string;
  /** World region, such as `Western Africa`. Nations did not outlive the Exodus. */
  readonly region: string;
  readonly population: number;
}

/** Closer than this the chassis stands in the ruins of the place itself. */
const INSIDE_KM = 8;
/** Beyond this a settlement says nothing about where you are. */
const MAX_KM = 1500;
const MAX_REMEMBERED = 5000;

/** Rows are `[name, region, lat, lon, population]`, largest first. */
function parseSettlement(row: unknown): Settlement[] {
  if (!Array.isArray(row)) return [];
  const [name, region, lat, lon, population]: unknown[] = row;
  const isRow = typeof name === "string" && typeof region === "string" && typeof lat === "number" && typeof lon === "number" && typeof population === "number";
  return isRow ? [{ name, region, lat, lon, population }] : [];
}

export class PlaceNames {
  readonly settlements: readonly Settlement[];

  constructor(settlements: readonly Settlement[]) {
    this.settlements = settlements;
  }

  static async load(assets: AssetsBinding): Promise<PlaceNames> {
    const res = await assets.fetch(new Request("https://assets.internal/earth/v1/names.json"));
    if (!res.ok) throw new Error(`names.json: HTTP ${String(res.status)}`);
    const names = parseJson(await res.text());
    const rows = isRecord(names) && Array.isArray(names["places"]) ? names["places"] : [];
    return new PlaceNames(rows.flatMap(parseSettlement));
  }

  nearest(at: LatLon): { place: Settlement; km: number } | null {
    let best: { place: Settlement; km: number } | null = null;
    // A degree of latitude is 111 km, so most of the list is skipped without any trigonometry.
    for (const place of this.settlements) {
      if (Math.abs(place.lat - at.lat) * 111 > (best?.km ?? MAX_KM)) continue;
      const km = distanceKm(place, at);
      if (km < (best?.km ?? MAX_KM)) best = { place, km };
    }
    return best;
  }

  /** `ruins of Lisbon, Southern Europe` or `38 km SE of Lisbon, Southern Europe`. */
  describe(at: LatLon): string {
    const near = this.nearest(at);
    if (!near) return "far from any charted settlement";
    const label = [near.place.name, near.place.region].filter((s) => s !== "").join(", ");
    if (near.km <= INSIDE_KM) return `ruins of ${label}`;
    const side = formatCompassDirection(bearingDegrees(near.place.lat, near.place.lon, at.lat, at.lon));
    return `${String(Math.round(near.km))} km ${side} of ${label}`;
  }

  /** `describe` for cells, remembered: units ask about the same few cells again and again. */
  describer(): (h3Index: string) => string {
    const known = new Map<string, string>();
    return (h3Index) => {
      const label = known.get(h3Index) ?? this.describe(cellCentre(h3Index));
      if (known.size >= MAX_REMEMBERED) known.clear();
      known.set(h3Index, label);
      return label;
    };
  }
}
