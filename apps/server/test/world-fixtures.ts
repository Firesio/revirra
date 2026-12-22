/** Shared worlds for kernel, `SectorDO` and MCP tests. */

import type { HexCell } from "@revirra/kernel";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord } from "../src/util.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";

export const HOME_H3 = "8821626457fffff";
export const EAST_H3 = "8821626455fffff";
export const START_MS = 1_700_000_000_000;
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../migrations");
export const MIGRATION_SQL = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"))
  .join("\n");

export const FORBIDDEN_VOCAB = [
  "game", "player", "turn", "score", "level", "xp", "class", "unlock",
  "blueprint", "quest", "menu", "charges", "decode", "log_thought",
  "simulation", "roleplay", "swarm",
] as const;

export function makeCell(h3Index: string, lat: number, lon: number, neighbors: string[], resources: HexCell["resources"] = {}): HexCell {
  return {
    h3Index,
    lat,
    lon,
    neighbors,
    resources,
    elevationM: 25,
    biome: "sulfate_hardpan",
    isWater: false,
    fordableRuin: false,
    fordFloodedUntilEpochMin: 0,
    sunlightIndex: 0.9,
    windIndex: 0.7,
    geothermalIndex: 0.1,
    waterAvailability: 0.2,
    urbanRuinDensity: 0.5,
    poi: null,
    groundItems: {},
    revivalMetrics: { soilHealth: 0.1, biomass: 0.05, airPurity: 0.4 },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
    discoveredBy: null,
    discoveredAtEpochMin: null,
  };
}

export function makeCells(): HexCell[] {
  return [
    makeCell(HOME_H3, 37.77, -122.41, [EAST_H3], { scrap_steel: 240, copper: 60 }),
    makeCell(EAST_H3, 37.77, -122.4, [HOME_H3], { silicon_waste: 120 }),
  ];
}

export function deploy(kernel: SectorKernel, sponsorId: string, payload: Record<string, unknown>, nowMs: number = START_MS): string {
  const outcome = kernel.deploy(sponsorId, payload, nowMs);
  if (!outcome.ok) throw new Error(`deploy refused: ${outcome.error}`);
  return outcome.unitId;
}

/** Two sponsors at the landing hex: `unit-01` (mars-trust) and `unit-02` (ceres-bloc). */
export function makeKernel(startRealTimeMs: number = START_MS): SectorKernel {
  const kernel = new SectorKernel({ sectorId: "s01-sf-bay", seed: 11, cells: makeCells(), landingCorridorH3: HOME_H3, startRealTimeMs });
  deploy(kernel, "mars-trust", { loadout: "SURVEYOR", callsign: "KESTREL-01" }, startRealTimeMs);
  deploy(kernel, "ceres-bloc", { loadout: "EXTRACTOR", callsign: "OSPREY-02" }, startRealTimeMs);
  return kernel;
}

/** A `SectorDO` with fake storage, reachable through `env.SECTOR_DO`. */
export function bootSector(kernel: SectorKernel | null = makeKernel(), envOverrides: Parameters<typeof createFakeEnv>[0] = {}) {
  const clock = { ms: START_MS };
  const doState = new FakeDoState();
  const fake = createFakeEnv(envOverrides);
  fake.d1.execSchema(MIGRATION_SQL);
  const sector = new SectorDO(doState, fake.env, kernel, () => clock.ms);
  fake.env.SECTOR_DO = { getByName: () => sector };
  return { ...fake, clock, doState, sector };
}

export async function post(sector: SectorDO, route: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await sector.fetch(new Request(`https://sector.internal${route}`, { method: "POST", body: JSON.stringify(body) }));
  const parsed: unknown = await res.json();
  return isRecord(parsed) ? parsed : {};
}
