/** Everything about the Earth itself comes as files that never change, so the browser keeps them. */

import { decodeTerrainTile, elevationAt, placesAround, reliefOver, sampleTerrain, OPEN_OCEAN, type GroundSample, type TerrainTile } from "@revirra/kernel";
import type { LatLon } from "../geo.js";
import type { GlobeImages } from "./gl-earth.js";
import { isLandTile, tileAt, tileKey, type TileLookup, type TilePos } from "../earth/tile-atlas.js";

const BASE = "/earth/v1";
/** A decoded tile takes 270 KB; two screens' worth is plenty. */
const MAX_TILES = 32;
const RETRY_MS = 4000;

async function fetchPicture(name: string): Promise<ImageBitmap> {
  const res = await fetch(`${BASE}/${name}.webp`);
  if (!res.ok) throw new Error(`${name}: HTTP ${String(res.status)}`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

export async function loadGlobe(): Promise<GlobeImages> {
  const [land, height, dry] = await Promise.all([fetchPicture("globe-land"), fetchPicture("globe-height"), fetchPicture("globe-dry")]);
  return { land, height, dry };
}

async function fetchTile(id: string): Promise<TerrainTile> {
  const res = await fetch(`${BASE}/tiles/${id}.bin`);
  if (!res.ok || !res.body) throw new Error(`tile ${id}: HTTP ${String(res.status)}`);
  const tile = decodeTerrainTile(id, await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if (!tile) throw new Error(`tile ${id} is damaged`);
  return tile;
}

export class TileStore {
  /** Least recently wanted first. */
  private readonly tiles = new Map<string, TerrainTile>();
  private readonly pending = new Set<string>();
  private readonly onArrival: (pos: TilePos) => void;

  constructor(onArrival: (pos: TilePos) => void) {
    this.onArrival = onArrival;
  }

  readonly lookup: TileLookup = (pos) => (isLandTile(pos) ? this.tiles.get(tileKey(pos)) : null);

  want(positions: readonly TilePos[]): void {
    for (const pos of positions.filter(isLandTile)) {
      const id = tileKey(pos);
      const known = this.tiles.get(id);
      if (known !== undefined) { this.tiles.delete(id); this.tiles.set(id, known); continue; }
      if (!this.pending.has(id)) void this.load(pos, id);
    }
  }

  private async load(pos: TilePos, id: string): Promise<void> {
    this.pending.add(id);
    try {
      this.tiles.set(id, await fetchTile(id));
      for (const oldest of this.tiles.keys()) {
        if (this.tiles.size <= MAX_TILES) break;
        this.tiles.delete(oldest);
      }
      this.pending.delete(id);
      this.onArrival(pos);
    } catch {
      // The globe pictures stand in until the connection is back.
      setTimeout(() => this.pending.delete(id), RETRY_MS);
    }
  }

  private heightAt(at: LatLon): number | undefined {
    const tile = this.lookup(tileAt(at));
    return tile ? elevationAt(tile, at.lat, at.lon) : tile === null ? OPEN_OCEAN.elevationM : undefined;
  }

  /** How high a point stands over the land around it, or `undefined` while a tile it takes is not here. */
  relief(at: LatLon): number | undefined {
    const own = this.heightAt(at);
    const places = placesAround(at);
    const around = places.flatMap((place) => this.heightAt(place) ?? []);
    return own === undefined || around.length < places.length ? undefined : reliefOver(own, around);
  }

  /** The ground at a point, or `undefined` while its tile is not here. */
  sample(at: LatLon): GroundSample | undefined {
    const tile = this.lookup(tileAt(at));
    if (tile === undefined) return undefined;
    return tile ? sampleTerrain(tile, at.lat, at.lon) : OPEN_OCEAN;
  }
}
