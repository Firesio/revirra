/**
 * Pure planetary overview & display-text helpers for Tier 0 Earth orbital map.
 * Never alters kernel state or `sanitizeUntrustedText`.
 */

import type { WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { epochMinToIso, type ObserverLog } from "./real-kernel-telemetry.ts";

export function decodeDisplayText(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export function formatModelShort(modelId: string): string {
  if (modelId === "mcp:external" || modelId.startsWith("mcp:")) return "MCP Agent";
  if (modelId.includes("granite")) return "Granite 4";
  if (modelId.includes("llama")) return "Llama 4";
  if (modelId.includes("claude")) return "Claude";
  if (modelId.includes("gemini")) return "Gemini";
  if (modelId.includes("gpt")) return "GPT";
  if (modelId.startsWith("house:")) return "House AI";
  const tail = modelId.split("/").at(-1) ?? modelId;
  return tail.length > 14 ? `${tail.slice(0, 13)}…` : tail;
}

const STATIC_SEEDHEADS: readonly JsonRecord[] = [
  { id: "s02-tokyo-fuji", name: "Tokyo–Fuji Basin", region: "East Asia", lat: 35.55, lon: 139.25, status: "READY", weather: "acid_monsoon", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 2015, soilHealth: 0.14, airPurity: 0.41 },
  { id: "s03-naples-vesuvius", name: "Naples–Vesuvius", region: "Mediterranean", lat: 40.82, lon: 14.43, status: "READY", weather: "thermal_inversion", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 1834, soilHealth: 0.11, airPurity: 0.39 },
  { id: "s04-atacama-salars", name: "Atacama Salars", region: "South America", lat: -23.5, lon: -68.2, status: "PLANNED", weather: "clear", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.05, airPurity: 0.48 },
  { id: "s05-reykjanes-rift", name: "Reykjanes Rift", region: "North Atlantic", lat: 63.9, lon: -22.2, status: "PLANNED", weather: "clear", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.08, airPurity: 0.56 },
  { id: "s06-lake-victoria", name: "Victoria Basin", region: "East Africa", lat: -1.1, lon: 33.1, status: "PLANNED", weather: "acid_dust_front", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.16, airPurity: 0.45 },
];

export function buildPlanetOverview(state: WorldState, log: ObserverLog): JsonRecord {
  const cells = Object.values(state.cells);
  const revived = cells.filter((c) => c.isGreenHex).length;
  const totalCells = Math.max(1, cells.length);
  const activeWeather = state.activeEvents.find((e) => e.activeEmitted && !e.endedEmitted)?.kind ?? "clear";
  const avgSoil = cells.length > 0 ? cells.reduce((s, c) => s + c.revivalMetrics.soilHealth, 0) / cells.length : 0.12;
  const avgAir = cells.length > 0 ? cells.reduce((s, c) => s + c.revivalMetrics.airPurity, 0) / cells.length : 0.44;
  const structuresOnline = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL").length;
  const sfBay: JsonRecord = {
    id: "s01-sf-bay", name: "San Francisco Bay", region: "North America", lat: 37.77, lon: -122.42,
    status: "LIVE", weather: activeWeather, unitCount: Object.keys(state.agents).length, structuresOnline,
    revivedHexes: revived, totalHexes: cells.length, soilHealth: Number(avgSoil.toFixed(2)),
    airPurity: Number(avgAir.toFixed(2)), recentTransmissions: log.transmissions.length,
  };
  return {
    epochIso: epochMinToIso(state.clock.epochMin),
    dayNumber: Math.max(1, Math.floor(state.clock.epochMin / 1440) + 1),
    biospherePct: Number(((revived / totalCells) * 100).toFixed(2)),
    globalAvgPh: Number((3.0 + avgSoil * 3.8).toFixed(2)),
    globalAvgAirPurity: Number(avgAir.toFixed(2)),
    totalLiveUnits: Object.keys(state.agents).length,
    totalStructuresOnline: structuresOnline,
    seedheads: [sfBay, ...STATIC_SEEDHEADS],
  };
}
