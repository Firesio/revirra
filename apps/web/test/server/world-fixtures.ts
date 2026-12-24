/** Shared worlds for kernel, `WorldDO` and MCP tests. */

import type { DeployRequest } from "@revirra/contract";
import { buildGroundCell, type GroundSample, type HexCell } from "@revirra/kernel";
import { runInDurableObject } from "cloudflare:test";
import { vi } from "vitest";
import { cellAt, cellsWithin, siteOf } from "../../server/world/earth-grid.ts";
import { WorldKernel, type WorldKernelConfig } from "../../server/world/world-kernel.ts";
import { WorldStore } from "../../server/world/world-store.ts";
import type { WorldDO } from "../../server/world/world-do.ts";
import { createTestEnv } from "./test-env.ts";

/** Dry upland outside Nairobi, far from any coast. */
export const HOME_H3 = cellAt({ lat: -1.35, lon: 36.95 });
export const [NEAR_H3 = "", RING2_H3 = "", FAR_H3 = ""] = [cellsWithin(HOME_H3, 1)[1], cellsWithin(HOME_H3, 2).at(-1), cellsWithin(HOME_H3, 3).at(-1)];
/**
 * Ahead of the real clock, so no alarm ever fires on its own: tests run alarms themselves. Before
 * 2038, because the OAuth store gives KV its expiry times in 32-bit seconds.
 */
export const START_MS = 2_000_000_000_000;
export const FORBIDDEN_VOCAB = [
  "game", "player", "turn", "score", "level", "xp", "class", "unlock",
  "blueprint", "quest", "menu", "charges", "decode", "log_thought",
  "simulation", "roleplay", "swarm",
] as const;

const FLAT: GroundSample = { elevationM: 1600, isLand: true, isLake: false, isRiver: false, urbanShare: 0, aridity: 0.4, geothermal: 0 };

/** Bare flat ground with nothing on it, three rings around `HOME_H3`. */
function makeCells(): HexCell[] {
  const resources: Record<string, HexCell["resources"]> = {
    [HOME_H3]: { scrap_steel: 240, copper: 60 },
    [NEAR_H3]: { silicon_waste: 120 },
  };
  return cellsWithin(HOME_H3, 3).map((h3) => ({ ...buildGroundCell(11, siteOf(h3), FLAT, 0), poi: null, resources: resources[h3] ?? {} }));
}

const describePlace: WorldKernelConfig["describePlace"] = () => "12 km SE of Nairobi, Eastern Africa";

export function emptyKernel(cells: HexCell[] = makeCells()): WorldKernel {
  return new WorldKernel({ seed: 11, startRealTimeMs: START_MS, describePlace, cells });
}

/** Puts a chassis exactly on `h3`, without the drift of a real descent. */
export function deploy(kernel: WorldKernel, sponsorId: string, payload: DeployRequest, h3: string = HOME_H3): string {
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
export function savedKernel(world: DurableObjectStub<WorldDO>): Promise<WorldKernel> {
  return runInDurableObject(world, (_, state) => {
    const store = new WorldStore(state.storage);
    const saved = store.readWorld();
    if (!saved) throw new Error("nothing saved");
    return WorldKernel.restore(saved, store.readCharted(), describePlace);
  });
}

export const setClock = (ms: number): void => {
  vi.setSystemTime(ms);
};

/** A `WorldDO` over the real Earth on empty storage, its clock standing at `START_MS`. */
export async function bootWorld(kernel: WorldKernel | null = null, envOverrides: Partial<Env> = {}) {
  const env = await createTestEnv(envOverrides);
  vi.useFakeTimers({ toFake: ["Date"], now: START_MS });
  const world = env.WORLD_DO.getByName("earth");
  if (kernel) {
    await runInDurableObject(world, (_, state) => {
      new WorldStore(state.storage).save(kernel.takeChanges());
    });
  }
  return { env, world };
}

export const alarmOf = (world: DurableObjectStub<WorldDO>): Promise<number | null> =>
  runInDurableObject(world, (_, state) => state.storage.getAlarm());

/** A hardware command as the MCP endpoint hands it to the world. */
export const command = (world: DurableObjectStub<WorldDO>, sponsorId: string, toolName: string, args: Record<string, unknown> = {}, unitId?: string) =>
  world.execute(sponsorId, { unitId, toolName, args, diagNote: undefined });
