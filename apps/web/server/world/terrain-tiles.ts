/** Terrain tiles from the static assets: requests to them are free and they never change. */

import { OPEN_OCEAN, decodeTerrainTile, hasTerrainTile, sampleTerrain, terrainTileId, type GroundSample, type TerrainTile } from "@revirra/kernel";
import type { AssetsBinding } from "../cf-types.ts";
import type { LatLon } from "./earth-grid.ts";

/** A decoded tile takes about 270 KB. */
const MAX_TILES = 48;

export class TerrainTiles {
  private readonly assets: AssetsBinding;
  /** Least recently used first. */
  private readonly tiles = new Map<string, TerrainTile>();

  constructor(assets: AssetsBinding) {
    this.assets = assets;
  }

  private async fetchTile(id: string): Promise<TerrainTile> {
    const res = await this.assets.fetch(new Request(`https://assets.internal/earth/v1/tiles/${id}.bin`));
    if (!res.ok || !res.body) throw new Error(`terrain tile ${id}: HTTP ${String(res.status)}`);
    const tile = decodeTerrainTile(id, await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    if (!tile) throw new Error(`terrain tile ${id} is damaged`);
    return tile;
  }

  private async tile(id: string): Promise<TerrainTile> {
    const tile = this.tiles.get(id) ?? (await this.fetchTile(id));
    this.tiles.delete(id);
    this.tiles.set(id, tile);
    for (const oldest of this.tiles.keys()) {
      if (this.tiles.size <= MAX_TILES) break;
      this.tiles.delete(oldest);
    }
    return tile;
  }

  /** Samples the ground at each point, in order. */
  async sample(points: readonly LatLon[]): Promise<GroundSample[]> {
    const wanted = new Map<string, TerrainTile>();
    const ids = points.map((p) => (hasTerrainTile(p.lat, p.lon) ? terrainTileId(p.lat, p.lon) : ""));
    await Promise.all([...new Set(ids)].filter((id) => id !== "").map(async (id) => wanted.set(id, await this.tile(id))));
    return points.map((p, i) => {
      const tile = wanted.get(ids[i] ?? "");
      return tile ? sampleTerrain(tile, p.lat, p.lon) : OPEN_OCEAN;
    });
  }
}
