/** Shared worlds for kernel, `WorldDO` and MCP tests. */

import { buildGroundCell, type GroundSample, type HexCell } from "@revirra/kernel";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { cellAt, cellsWithin, siteOf } from "../src/world/earth-grid.ts";
import { WorldKernel, type WorldKernelConfig } from "../src/world/world-kernel.ts";
import { WorldStore } from "../src/world/world-store.ts";
import { WorldDO } from "../src/world/world-do.ts";
import { isRecord } from "../src/util.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";

/** Dry upland outside Nairobi, far from any coast. */
export const HOME_H3 = cellAt({ lat: -1.35, lon: 36.95 });
export const [NEAR_H3 = "", RING2_H3 = "", FAR_H3 = ""] = [cellsWithin(HOME_H3, 1)[1], cellsWithin(HOME_H3, 2).at(-1), cellsWithin(HOME_H3, 3).at(-1)];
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

const FLAT: GroundSample = { elevationM: 1600, isLand: true, isLake: false, isRiver: false, urbanShare: 0, aridity: 0.4, geothermal: 0 };

/** Bare flat ground with nothing on it, three rings around `HOME_H3`. */
export function makeCells(): HexCell[] {
  const resources: Record<string, HexCell["resources"]> = {
    [HOME_H3]: { scrap_steel: 240, copper: 60 },
    [NEAR_H3]: { silicon_waste: 120 },
  };
  return cellsWithin(HOME_H3, 3).map((h3) => ({ ...buildGroundCell(11, siteOf(h3), FLAT), poi: null, resources: resources[h3] ?? {} }));
}

export const describePlace: WorldKernelConfig["describePlace"] = () => "12 km SE of Nairobi, Eastern Africa";

export function emptyKernel(cells: HexCell[] = makeCells()): WorldKernel {
  return new WorldKernel({ seed: 11, startRealTimeMs: START_MS, describePlace, cells });
}

/** Puts a chassis exactly on `h3`, without the drift of a real descent. */
export function deploy(kernel: WorldKernel, sponsorId: string, payload: Record<string, unknown>, h3: string = HOME_H3): string {
  const outcome = kernel.deploy(sponsorId, payload, h3, START_MS);
  if (!outcome.ok) throw new Error(`deploy refused: ${outcome.error}`);
  const unit = kernel.state.agents[outcome.unitId];
  if (unit) unit.h3Index = h3;
  return outcome.unitId;
}

/** Two sponsors on one cell: `unit-01` (mars-trust) and `unit-02` (ceres-bloc). */
export function makeKernel(): WorldKernel {
  const kernel = emptyKernel();
  deploy(kernel, "mars-trust", { loadout: "SURVEYOR", callsign: "KESTREL-01" });
  deploy(kernel, "ceres-bloc", { loadout: "EXTRACTOR", callsign: "OSPREY-02" });
  return kernel;
}

/** What a `WorldDO` with this storage would wake up with, without its ground. */
export function savedKernel(doState: FakeDoState): WorldKernel {
  const store = new WorldStore(doState.storage);
  const saved = store.readWorld();
  if (!saved) throw new Error("nothing saved");
  return WorldKernel.restore(saved, store.readCharted(), describePlace);
}

/** A `WorldDO` over the real Earth with fake storage, reachable through `env.WORLD_DO`. */
export function bootWorld(kernel: WorldKernel | null = null, envOverrides: Parameters<typeof createFakeEnv>[0] = {}) {
  const clock = { ms: START_MS };
  const doState = new FakeDoState();
  const fake = createFakeEnv(envOverrides);
  fake.d1.execSchema(MIGRATION_SQL);
  if (kernel) new WorldStore(doState.storage).save(kernel.takeChanges());
  const boot = () => new WorldDO(doState, fake.env, () => clock.ms);
  const world = boot();
  fake.env.WORLD_DO = { getByName: () => world };
  return { ...fake, clock, doState, world, boot };
}

export async function post(world: WorldDO, route: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await world.fetch(new Request(`https://world.internal${route}`, { method: "POST", body: JSON.stringify(body) }));
  const parsed: unknown = await res.json();
  return isRecord(parsed) ? parsed : {};
}
