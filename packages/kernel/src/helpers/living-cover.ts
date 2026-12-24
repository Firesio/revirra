/** Living cover: which kinds grow on a cell, how it spreads and how it is lost. */

import { SEEDS } from "../types/index";
import { clamp } from "./state-utils";
import type { CatalogueData, H3Index, HexCell, SeedId, WorldState } from "../types/index";

/** Cover that is gone to the last shoot does not come back without new seed. What a hood keeps stays. */
export function cutCover(cell: HexCell, by: number, kept = 0): void {
  const before = cell.revivalMetrics.biomass;
  if (before <= kept || by <= 0) return;
  cell.revivalMetrics.biomass = clamp(before - by, kept, 1);
  if (cell.revivalMetrics.biomass <= 0) delete cell.flora;
}

/** The rows a standing seed_bed covers, whoever built it. */
export function hoodedCover(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): number {
  const beds = Object.values(state.structures).filter((s) => s.h3Index === h3Index && s.status === "OPERATIONAL");
  return Math.max(0, ...beds.flatMap((s) => catalogue.designs[s.template]?.channels ?? []).map((c) => (c.type === "BiomassGrowth" ? c.hoodedCover : 0)));
}

export function sow(cell: HexCell, kinds: readonly SeedId[]): void {
  const all = SEEDS.filter((seed) => kinds.includes(seed) || cell.flora?.includes(seed));
  if (all.length > (cell.flora?.length ?? 0)) cell.flora = all;
}

export function describeCover(cell: HexCell): string {
  const { biomass } = cell.revivalMetrics;
  if (biomass < 0.01) return "";
  const kinds = (cell.flora ?? []).map((seed) => seed.replace("seed_", "")).join(", ");
  return `living cover ${String(Math.round(biomass * 100))}%${kinds ? ` (${kinds})` : ""}`;
}
