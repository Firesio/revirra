/**
 * Cast-free decoder for `/rpc/dev-init` payloads constructing a `RealSectorKernelAdapter`
 * from baked H3 cell records and unit configs.
 */

import type { HexCell, LoadoutId, MaterialRecord } from "@revirra/kernel";
import { BASE_MATERIALS } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { isRecord, readNumber, readString, readStringArray } from "../util.ts";
import { decodeBakedCell, wireCellNeighbors } from "./chunk-loader.ts";
import { parseDevPacingMode } from "./dev-pacing.ts";
import { RealSectorKernelAdapter, type RealKernelUnitConfig } from "./real-kernel-adapter.ts";

function parseLoadout(raw: string | undefined): LoadoutId {
  if (raw === "EXTRACTOR" || raw === "HAULER" || raw === "BUILDER" || raw === "SURVEYOR") {
    return raw;
  }
  return "SURVEYOR";
}

function parseMaterialRecord(raw: unknown): MaterialRecord | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const out: MaterialRecord = {};
  for (const mat of BASE_MATERIALS) {
    const qty = readNumber(raw, mat);
    if (qty !== undefined && qty > 0) {
      out[mat] = qty;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function decodeUnitConfig(raw: JsonRecord): RealKernelUnitConfig | null {
  const unitId = readString(raw, "unit_id");
  const callsign = readString(raw, "callsign");
  const h3Index = readString(raw, "h3_index");
  if (!unitId || !callsign || !h3Index) {
    return null;
  }
  const rawOrders = raw["orders"];
  const orders = isRecord(rawOrders)
    ? {
        hardConstraints: readStringArray(rawOrders, "hard_constraints") ?? ["Preserve chassis."],
        priorities: readStringArray(rawOrders, "priorities") ?? ["Survey and coordinate recovery."],
      }
    : undefined;
  const rawMode = readString(raw, "hosting_mode");
  const hostingMode = rawMode === "house" || rawMode === "link" ? rawMode : "mcp";
  return {
    unitId,
    callsign,
    loadout: parseLoadout(readString(raw, "loadout")),
    hostingMode,
    h3Index,
    sponsorTag: readString(raw, "sponsor_tag") ?? "operator-dev",
    nodeId: readString(raw, "node_id"),
    orders,
    inventory: parseMaterialRecord(raw["inventory"]),
    batteryKwh: readNumber(raw, "battery_kwh"),
  };
}

function decodeCells(raw: unknown): HexCell[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const cells: HexCell[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    const decoded = decodeBakedCell(item);
    if (decoded) {
      cells.push(decoded);
    }
  }
  return wireCellNeighbors(cells);
}

export function buildAdapterFromDevInit(payload: JsonRecord): { sectorId: string; adapter: RealSectorKernelAdapter } | null {
  const sectorId = readString(payload, "sector_id") ?? "s01-sf-bay";
  const seed = readNumber(payload, "seed") ?? 2427;
  const cells = decodeCells(payload["cells"]);
  const rawUnits = payload["units"];
  if (cells.length === 0 || !Array.isArray(rawUnits) || rawUnits.length === 0) {
    return null;
  }
  const units: RealKernelUnitConfig[] = [];
  for (const item of rawUnits) {
    if (!isRecord(item)) {
      continue;
    }
    const unit = decodeUnitConfig(item);
    if (unit) {
      units.push(unit);
    }
  }
  if (units.length === 0) {
    return null;
  }
  const landingCorridorH3 = readString(payload, "landing_corridor_h3") ?? cells[0]?.h3Index ?? "";
  const adapter = new RealSectorKernelAdapter({
    sectorId,
    seed,
    cells,
    landingCorridorH3,
    units,
    windDirectionDeg: readNumber(payload, "wind_direction_deg"),
    windSpeedMs: readNumber(payload, "wind_speed_ms"),
    devPacingMode: parseDevPacingMode(readString(payload, "pacing")),
  });
  return { sectorId, adapter };
}
