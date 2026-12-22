/** What the page holds before the first snapshot arrives. */

import type { ChronicleSnapshot, HighlightsSnapshot, SectorBootstrap } from "./types.js";

const SECTOR_ID = "s01-sf-bay";

export const EMPTY_SECTOR: SectorBootstrap = {
  sectorId: SECTOR_ID,
  sectorTitle: "",
  epochIso: "2427-04-12T08:00:00.000Z",
  subtick: 0,
  dayPhase: 0.33,
  weather: "clear",
  windDeg: 0,
  windSpeedMs: 0,
  revivedGreenHexes: 0,
  cells: [],
  units: [],
  wrecks: [],
  ticker: [],
  recap: { awayHoursLabel: "", keyEvents: [], buildsCompleted: [], revivedHexDelta: 0, refusals: [] },
};

export const EMPTY_HIGHLIGHTS: HighlightsSnapshot = { sectorId: SECTOR_ID, updatedAt: "", items: [] };

export const EMPTY_CHRONICLE: ChronicleSnapshot = { sectorId: SECTOR_ID, dayNumber: 1, headline: "", summaryParagraph: "", nodeStandings: [] };
