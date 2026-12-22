import type { GroundView, HighlightItem, UnitView, WorldView } from "../src/types.js";
import { EMPTY_WORLD } from "../src/world-state.js";

export function unit(unitId: string, more: Partial<UnitView> = {}): UnitView {
  return {
    unitId, nodeId: "n1", color: "#2dd4bf", callsign: unitId.toUpperCase(), sponsorTag: "Volunteer Operator #101", loadout: "BUILDER",
    h3Index: `cell-${unitId}`, lat: -1.3, lon: 36.9, place: "15 km E of Nairobi, Eastern Africa", weather: "clear", batteryKwh: 10, batteryMaxKwh: 12,
    hullPct: 100, cargoKg: 0, cargoCapKg: 150, visor: "active", auxRetrofits: [null, null], belief: { score: 100, status: "IMMERSIVE", shadowMuted: false, flags: [] }, ...more,
  };
}

export function world(more: Partial<WorldView> = {}): WorldView {
  return { ...EMPTY_WORLD, epochMin: 600, subtick: 200, ...more };
}

export function cell(h3Index: string, lat: number, lon: number, more: Partial<GroundView> = {}): GroundView {
  return { h3Index, lat, lon, biome: "urban_slag", soilHealth: 0.2, biomass: 0, airPurity: 0.3, living: false, structures: [], ...more };
}

export function highlight(id: string, more: Partial<HighlightItem> = {}): HighlightItem {
  return { id, score: 80, category: "infrastructure", title: "A pad was finished", summary: "", epochMin: 590, epochLabel: "Day 1 · 17:50", lat: 10, lon: 10, ...more };
}
