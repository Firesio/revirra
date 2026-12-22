/**
 * Localhost-only multi-player Dev Sandbox builder creating fresh `RealSectorKernelAdapter`
 * instances with customizable simulated players (1..6) and agents per player (1..4).
 */

import type { HexCell, LoadoutId } from "@revirra/kernel";
import { sanitizeNodeId } from "@revirra/kernel";
import type { RealKernelUnitConfig } from "./real-kernel-mappers.ts";
import type { DevPacingMode } from "./dev-pacing.ts";
import { RealSectorKernelAdapter } from "./real-kernel-adapter.ts";

interface SandboxTrustProfile {
  readonly sponsorId: string;
  readonly sponsorTag: string;
  readonly callsigns: readonly string[];
}

export const SANDBOX_TRUST_PROFILES: readonly SandboxTrustProfile[] = [
  { sponsorId: "mars-trust", sponsorTag: "Volunteer Operator #101 // Mars Trust", callsigns: ["KESTREL", "ANVIL", "MULE", "FORGE"] },
  { sponsorId: "ceres-syndicate", sponsorTag: "Volunteer Operator #202 // Ceres Syndicate", callsigns: ["ORION", "VEGA", "ATLAS", "NOMAD"] },
  { sponsorId: "l5-coalition", sponsorTag: "Volunteer Operator #303 // L5 Coalition", callsigns: ["LYRA", "DRACO", "AQUILA", "TITAN"] },
  { sponsorId: "jovian-compact", sponsorTag: "Volunteer Operator #404 // Jovian Compact", callsigns: ["SOLARIS", "TALOS", "HELIOS", "CRONOS"] },
  { sponsorId: "luna-archive", sponsorTag: "Volunteer Operator #505 // Luna Archive", callsigns: ["SELENE", "ARGUS", "PYRENE", "VULCAN"] },
  { sponsorId: "vesta-foundry", sponsorTag: "Volunteer Operator #606 // Vesta Foundry", callsigns: ["IRONCLAD", "BASALT", "CINDER", "QUARTZ"] },
];

const LOADOUT_ROTATION: readonly LoadoutId[] = ["SURVEYOR", "EXTRACTOR", "HAULER", "BUILDER"];

function bfsHopDistances(cellsById: ReadonlyMap<string, HexCell>, startH3: string): Map<string, number> {
  const dist = new Map<string, number>();
  const queue: string[] = [startH3];
  dist.set(startH3, 0);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) break;
    const d = dist.get(cur) ?? 0;
    if (d >= 8) continue;
    const cell = cellsById.get(cur);
    if (!cell) continue;
    for (const nb of cell.neighbors) {
      if (!dist.has(nb) && cellsById.has(nb)) {
        dist.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }
  return dist;
}

export function pickSpreadAnchorHexes(cells: readonly HexCell[], landingH3: string, count: number): string[] {
  const byId = new Map<string, HexCell>();
  for (const c of cells) byId.set(c.h3Index, c);
  const landCells = cells.filter((c) => !c.isWater);
  if (landCells.length === 0) return [];
  const startCell = (byId.get(landingH3) && !byId.get(landingH3)?.isWater) ? landingH3 : landCells[0]?.h3Index ?? landingH3;
  const hops = bfsHopDistances(byId, startCell);
  const candidates = landCells
    .filter((c) => c.h3Index !== startCell)
    .sort((a, b) => {
      const da = Math.abs((hops.get(a.h3Index) ?? 6) - 3);
      const db = Math.abs((hops.get(b.h3Index) ?? 6) - 3);
      return da - db || a.h3Index.localeCompare(b.h3Index);
    });
  const chosen: string[] = [startCell];
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    const candHops = bfsHopDistances(byId, cand.h3Index);
    const wellSpaced = chosen.every((h) => (candHops.get(h) ?? 99) >= 2);
    if (wellSpaced) chosen.push(cand.h3Index);
  }
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (!chosen.includes(cand.h3Index)) chosen.push(cand.h3Index);
  }
  return chosen;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

export interface SandboxResetOptions {
  readonly sectorId: string;
  readonly players: number;
  readonly agentsPerPlayer: number;
  readonly hostingMode: "house" | "mcp" | "link";
  readonly seed?: number;
  readonly pacing?: DevPacingMode | null;
}

export interface SandboxUnitMeta {
  readonly unit_id: string;
  readonly callsign: string;
  readonly loadout: LoadoutId;
  readonly node_id: string;
  readonly sponsor_id: string;
  readonly sponsor_tag: string;
  readonly hosting_mode: "house" | "mcp" | "link";
  readonly h3_index: string;
}

function buildUnitConfigs(
  anchors: readonly string[],
  landingH3: string,
  players: number,
  agentsPerPlayer: number,
  hostingMode: "house" | "mcp" | "link",
): { unitConfigs: RealKernelUnitConfig[]; unitsMeta: SandboxUnitMeta[] } {
  const unitConfigs: RealKernelUnitConfig[] = [];
  const unitsMeta: SandboxUnitMeta[] = [];
  let seq = 0;
  for (let p = 0; p < players; p += 1) {
    const profile = SANDBOX_TRUST_PROFILES[p % SANDBOX_TRUST_PROFILES.length];
    if (!profile) continue;
    const nodeId = sanitizeNodeId(profile.sponsorId) || `node-${String(p + 1)}`;
    const anchorH3 = anchors[p] ?? anchors[0] ?? landingH3;
    for (let a = 0; a < agentsPerPlayer; a += 1) {
      seq += 1;
      const unitId = `unit-${String(seq).padStart(2, "0")}`;
      const callsign = `${profile.callsigns[a % profile.callsigns.length] ?? "ROVER"}-${String(a + 1).padStart(2, "0")}`;
      const loadout = LOADOUT_ROTATION[(p + a) % LOADOUT_ROTATION.length] ?? "SURVEYOR";
      unitConfigs.push({ unitId, callsign, loadout, hostingMode, h3Index: anchorH3, sponsorTag: profile.sponsorTag, nodeId, batteryKwh: 12.0 });
      unitsMeta.push({ unit_id: unitId, callsign, loadout, node_id: nodeId, sponsor_id: profile.sponsorId, sponsor_tag: profile.sponsorTag, hosting_mode: hostingMode, h3_index: anchorH3 });
    }
  }
  return { unitConfigs, unitsMeta };
}

function resetCellsForSandbox(existingCells: readonly HexCell[]): HexCell[] {
  return existingCells.map((c) => ({
    ...c,
    groundItems: {},
    occupiedByUnitId: null,
    isGreenHex: false,
    discoveredBy: null,
    discoveredAtEpochMin: null,
    revivedByNodeId: undefined,
    tailingsLoad: 0,
    busBufferKwh: 0,
    fordFloodedUntilEpochMin: 0,
  }));
}

export function buildSandboxResetAdapter(
  existingCells: readonly HexCell[],
  landingH3: string,
  opts: SandboxResetOptions,
): { adapter: RealSectorKernelAdapter; players: number; agentsPerPlayer: number; unitsMeta: SandboxUnitMeta[] } {
  const players = clampInt(opts.players, 1, 6);
  const agentsPerPlayer = clampInt(opts.agentsPerPlayer, 1, 4);
  const anchors = pickSpreadAnchorHexes(existingCells, landingH3, players);
  const { unitConfigs, unitsMeta } = buildUnitConfigs(anchors, landingH3, players, agentsPerPlayer, opts.hostingMode);
  const adapter = new RealSectorKernelAdapter({
    sectorId: opts.sectorId,
    seed: opts.seed ?? 2427,
    cells: resetCellsForSandbox(existingCells),
    landingCorridorH3: landingH3,
    units: unitConfigs,
    startRealTimeMs: Date.now(),
    devPacingMode: opts.pacing ?? null,
  });
  return { adapter, players, agentsPerPlayer, unitsMeta };
}
