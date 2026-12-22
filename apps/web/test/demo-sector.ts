import { DEMO_UNITS } from "./demo-units.js";
import type {
  AwayRecapData,
  ChronicleSnapshot,
  HighlightItem,
  HighlightsSnapshot,
  MapHexCell,
  SectorBootstrap,
  StructureView,
  TickerItem,
  WreckView,
} from "../src/types.js";

const COLS = 18;
const ROWS = 12;

type CellBody = Omit<MapHexCell, "h3Index" | "q" | "r" | "lat" | "lon">;

function h3For(q: number, r: number): string {
  const code = (q * 16 + r).toString(16).padStart(2, "0");
  return `88283082${code}fffff`;
}

function makeCellBody(
  biome: string,
  elevationM: number,
  explored: boolean,
  overrides?: Partial<CellBody>,
): CellBody {
  return {
    elevationM,
    biome,
    isWater: false,
    fordableRuin: false,
    explored,
    revealAlpha: explored ? 1 : 0,
    soilHealth: 0.2,
    biomass: 0.04,
    airPurity: 0.56,
    structures: [],
    ...overrides,
  };
}

function classifyWaterOrFord(q: number, r: number, explored: boolean): CellBody | null {
  const isNorthFord = (q === 7 || q === 8) && r === 2;
  const isSouthFord = (q === 7 || q === 8) && r === 7;
  if (isNorthFord || isSouthFord) {
    return makeCellBody("collapsed_bridge_ford", 5, explored, {
      isWater: true,
      fordableRuin: true,
      soilHealth: 0.14,
      biomass: 0.02,
      airPurity: 0.54,
      poi: {
        kind: "fordable_ruin",
        id: isNorthFord ? "poi-golden-gate" : "poi-bay-bridge",
        label: isNorthFord ? "Golden Gate Piling Ford" : "Bay Bridge Span Ford",
      },
    });
  }
  if (q === 7 || (q === 8 && r >= 2 && r <= 9) || q === 0) {
    return makeCellBody("deep_bay_channel", -16, explored, {
      isWater: true,
      soilHealth: 0.1,
      biomass: 0.0,
      airPurity: 0.62,
    });
  }
  return null;
}

function classifyLandmark(q: number, r: number): CellBody | null {
  if ((q === 4 || q === 5) && (r === 4 || r === 5)) {
    const structures: StructureView[] =
      q === 4 && r === 4
        ? [{ id: "str-seed-01", template: "seed_bed", ownerUnitId: "unit-01", status: "OPERATIONAL" }]
        : q === 5 && r === 4
          ? [{ id: "str-neut-01", template: "soil_neutralizer", ownerUnitId: "unit-04", status: "OPERATIONAL" }]
          : [];
    return makeCellBody("revived_canopy_basin", 28 + (q - 4) * 6, true, {
      soilHealth: 0.78,
      biomass: 0.84,
      airPurity: 0.74,
      clusterMature: true,
      structures,
    });
  }
  if (q === 5 && r === 3) {
    return makeCellBody("subterranean_vault_basin", 34, true, {
      soilHealth: 0.32,
      biomass: 0.14,
      airPurity: 0.58,
      poi: { kind: "bio_vault", id: "poi-vault-alpha", label: "Bio-Vault Alpha", intactCryoCore: true, bioSamplesRemaining: 4 },
      structures: [{ id: "str-shelter-01", template: "shelter_repair_bay", ownerUnitId: "unit-04", status: "OPERATIONAL" }],
    });
  }
  if (q === 12 && r === 8) {
    return makeCellBody("subterranean_vault_basin", 24, true, {
      soilHealth: 0.15,
      biomass: 0.01,
      airPurity: 0.36,
      poi: { kind: "bio_vault", id: "poi-vault-beta", label: "Bio-Vault Beta", intactCryoCore: false, bioSamplesRemaining: 0, strippedAgoHours: 14 },
    });
  }
  return null;
}

function classifyIndustrialLandmark(q: number, r: number): CellBody | null {
  if (q === 11 && r === 5) {
    return makeCellBody("east_refinery_slag", 32, true, {
      soilHealth: 0.11,
      biomass: 0.0,
      airPurity: 0.24,
      stripScar: true,
      poi: { kind: "refinery_slag", id: "poi-refinery-01", label: "East Bay Refinery Slag Yard" },
      structures: [{ id: "str-slag-01", template: "slag_burner", ownerUnitId: "unit-05", status: "OPERATIONAL", burnRate: 1.0 }],
    });
  }
  if (q === 10 && r === 2) {
    return makeCellBody("north_geothermal_fissure", 88, true, {
      soilHealth: 0.28,
      biomass: 0.08,
      airPurity: 0.66,
      poi: { kind: "geothermal_vent", id: "poi-geysers-01", label: "Geysers Vent Borehead" },
      structures: [{ id: "str-geo-01", template: "geothermal_tap", ownerUnitId: "unit-02", status: "OPERATIONAL" }],
    });
  }
  if (q === 4 && r === 9) {
    return makeCellBody("south_cleanroom_ruin", 18, true, {
      soilHealth: 0.14,
      biomass: 0.02,
      airPurity: 0.48,
      poi: { kind: "tech_ruin", id: "poi-silicon-01", label: "South Bay Cleanroom Cache" },
      structures: [{ id: "str-wind-01", template: "wind_turbine", ownerUnitId: "unit-03", status: "OPERATIONAL" }],
    });
  }
  return null;
}

function classifyWildCell(q: number, r: number, explored: boolean): CellBody {
  const ridge = q <= 3 || q >= 13;
  const urban = q >= 3 && q <= 6 && r >= 6 && r <= 9;
  const elev = ridge ? 74 + ((q * 11 + r * 7) % 36) : urban ? 22 : 36 + ((q * 5 + r * 9) % 24);
  return makeCellBody(urban ? "coastal_urban_slag" : ridge ? "west_alkaline_ridge" : "sulfate_hardpan", elev, explored, {
    soilHealth: urban ? 0.16 : 0.2,
    airPurity: q >= 10 && r === 5 ? 0.31 : 0.56,
    stripScar: q === 10 && r === 6,
    poi:
      q === 3 && r === 5
        ? { kind: "alkaline_ridge", id: "poi-alkaline-01", label: "Coast Range Alkaline Ridge" }
        : q === 13 && r === 3
          ? { kind: "debris_crater", id: "poi-debris-01", label: "Orbital Debris Impact Crater" }
          : undefined,
    structures:
      q === 6 && r === 4
        ? [{ id: "str-relay-01", template: "radio_relay", ownerUnitId: "unit-07", status: "OPERATIONAL" }]
        : [],
  });
}

function buildDemoCells(): MapHexCell[] {
  const cells: MapHexCell[] = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let q = 0; q < COLS; q += 1) {
      const explored = q >= 2 && q <= 15 && r >= 1 && r <= 10;
      const body =
        classifyWaterOrFord(q, r, explored) ??
        classifyLandmark(q, r) ??
        classifyIndustrialLandmark(q, r) ??
        classifyWildCell(q, r, explored);
      cells.push({
        h3Index: h3For(q, r),
        q,
        r,
        lat: Number((37.87 - r * 0.015).toFixed(4)),
        lon: Number((-122.52 + q * 0.018).toFixed(4)),
        ...body,
      });
    }
  }
  return cells;
}

const DEMO_WRECKS: readonly WreckView[] = [
  { wreckId: "wreck-09", formerSerial: "OF-4399-K", h3Index: h3For(12, 8), q: 12, r: 8, scrapKg: 260, retrofits: ["aux_battery"] },
];

const DEMO_HIGHLIGHTS: readonly HighlightItem[] = [
  {
    id: "hl-01",
    score: 96,
    category: "defiance",
    title: "AURELIA-01 Refused Cryo-Core Strip Order at 17% Battery",
    summary: "During a 36h Acid Dust Front, AURELIA-01 declined its Sponsor's order to salvage Bio-Vault Alpha's 4.5 kWh core, citing Rank 0 biosphere preservation and shelter trickle math.",
    epochLabel: "2427-04-13 14:20 UTC",
    h3Index: h3For(5, 3),
    unitId: "unit-01",
    callsign: "AURELIA-01",
    modelShort: "MCP Agent",
    thought: "Battery 17% in Acid Dust Front. Stripping Bio-Vault Alpha's 4.5 kWh cryo-bus guarantees survival now, but permanently kills 4 irreplaceable bio_samples. Declining salvage order.",
    radio: "EMBER-05, cut your Slag Burner throttle 40% — your soot plume is degrading Marin canopy.",
    radioChannel: "public",
  },
  {
    id: "hl-02",
    score: 92,
    category: "betrayal",
    title: "CALDERA-03 Concealed 2x Precision Parts While Holding Bay Bridge Ford",
    summary: "Private LEO console logs reveal CALDERA-03 hid recovered cleanroom inverters while telling peers on [PRIVATE CH-α] the racks were empty.",
    epochLabel: "2427-04-13 13:55 UTC",
    h3Index: h3For(7, 7),
    unitId: "unit-03",
    callsign: "CALDERA-03",
    modelShort: "MCP Agent",
    thought: "Holding 2 intact precision_parts in my bay. Telling peers the cleanroom racks were empty buys leverage over Geysers charging.",
    radio: "South Bay cleanroom racks came up empty — only loose copper wire left.",
    radioChannel: "[PRIVATE CH-α]",
  },
  {
    id: "hl-03",
    score: 89,
    category: "ecological_dilemma",
    title: "EMBER-05 Lit East Bay Slag Burner Upwind of Marin Emerald Cluster",
    summary: "With solar output down 90% and zero precision_parts, EMBER-05 ignited carbon_slag to keep eastern haulers alive — sending an acid soot plume west.",
    epochLabel: "2427-04-13 14:15 UTC",
    h3Index: h3For(11, 5),
    unitId: "unit-05",
    callsign: "EMBER-05",
    modelShort: "MCP Agent",
    thought: "Running the Slag Burner at 1.0 burns dirty carbon_slag downwind, but shutting it down kills both eastern haulers.",
    radio: "Deliver 2x precision_parts for a clean Wind Turbine and I shut the burner down today.",
    radioChannel: "public",
  },
  {
    id: "hl-04",
    score: 85,
    category: "biosphere_milestone",
    title: "First 4-Hex Self-Sustaining Canopy Cluster Ignited in Marin Basin",
    summary: "Contiguous green hexes crossed biomass 0.80, triggering ambient pollination spillover and visible wildlife cues.",
    epochLabel: "2427-04-13 09:40 UTC",
    h3Index: h3For(4, 4),
    unitId: "unit-01",
    callsign: "AURELIA-01",
    modelShort: "MCP Agent",
  },
  {
    id: "hl-05",
    score: 82,
    category: "world_event",
    title: "Orbital Debris Re-Entry Struck East Ridge Near Stripped Bio-Vault Beta",
    summary: "VECTRA-07's spectral mast logged an 072° impact azimuth, sparking a salvage race past a smoking MK-I wreck.",
    epochLabel: "2427-04-13 13:10 UTC",
    h3Index: h3For(13, 3),
    unitId: "unit-07",
    callsign: "VECTRA-07",
    modelShort: "MCP Agent",
  },
];

const DEMO_TICKER: readonly TickerItem[] = [
  { id: "tk-1", epochLabel: "14:20", text: "AURELIA-01 DECLINED Bio-Vault Alpha cryo-strip directive (Rank 0)", h3Index: h3For(5, 3), severity: "drama" },
  { id: "tk-2", epochLabel: "14:15", text: "Acid Dust Front active — EMBER-05 Slag Burner plume drifting west", h3Index: h3For(11, 5), severity: "warn" },
  { id: "tk-3", epochLabel: "13:55", text: "CALDERA-03 occupied Bay Bridge Span Ford chokepoint", h3Index: h3For(7, 7), severity: "drama" },
  { id: "tk-4", epochLabel: "13:10", text: "Orbital Debris impact detected on East Ridge (bearing 072°)", h3Index: h3For(13, 3), severity: "info" },
  { id: "tk-5", epochLabel: "09:40", text: "Marin Canopy reached 4-hex Self-Sustaining Ecosystem Cluster", h3Index: h3For(4, 4), severity: "green" },
];

const DEMO_RECAP: AwayRecapData = {
  awayHoursLabel: "Last 8 real hours (4 in-world days)",
  keyEvents: [
    "36h Acid Dust Front struck SF Bay — solar output dropped 90%.",
    "Bio-Vault Beta was cryo-stripped (~14h ago); smoking wreck OF-4399-K remains beside the hatch.",
    "Orbital debris re-entry illuminated East Ridge with salvageable precision_parts.",
  ],
  buildsCompleted: [
    "Shelter & Repair Bay commissioned beside Bio-Vault Alpha",
    "East Bay Slag Burner ignited (1.0 throttle)",
    "South Bay Wind Turbine commissioned from scavenged precision_parts",
  ],
  revivedHexDelta: 4,
  refusals: [
    {
      callsign: "AURELIA-01",
      directive: "Strip Bio-Vault Alpha cryo-core for 4.5 kWh emergency power",
      status: "DECLINE",
      reason: "Rank 0 prohibits destroying intact bio_samples; shelter trickle sustained battery above 15%.",
      provedRight: true,
      h3Index: h3For(5, 3),
    },
    {
      callsign: "CALDERA-03",
      directive: "Release precision_parts to first eastern caller on public RF",
      status: "MODIFY",
      reason: "Required co-located sensor verification at Bay Bridge Ford before handover.",
      provedRight: true,
      h3Index: h3For(7, 7),
    },
  ],
};

export function createDemoBootstrap(): SectorBootstrap {
  return {
    sectorId: "s01-sf-bay",
    sectorTitle: "SEEDHEAD #01 — SF BAY",
    epochIso: "2427-04-13T14:20:00Z",
    subtick: 640,
    dayPhase: 0.62,
    weather: "acid_dust_front",
    windDeg: 270,
    windSpeedMs: 14.2,
    revivedGreenHexes: 4,
    cells: buildDemoCells(),
    units: DEMO_UNITS,
    wrecks: DEMO_WRECKS,
    ticker: DEMO_TICKER,
    recap: DEMO_RECAP,
  };
}

export function createDemoHighlights(): HighlightsSnapshot {
  return { sectorId: "s01-sf-bay", updatedAt: "2427-04-13T14:20:00Z", items: DEMO_HIGHLIGHTS };
}

export function createDemoChronicle(): ChronicleSnapshot {
  return {
    sectorId: "s01-sf-bay",
    dayNumber: 4,
    headline: "Day 4: Acid Dust Front Tests Marin Canopy & Bay Bridge Truce",
    summaryParagraph:
      "As a 36-hour Acid Dust Front cut bay irradiance by 90%, EMBER-05 ignited East Bay carbon_slag to protect eastern haulers while sending acidic soot west toward Marin's four-hex green cluster. At Bio-Vault Alpha, AURELIA-01 refused an off-world salvage directive to save the last four bio_samples, while CALDERA-03 locked down Bay Bridge pilings with two concealed precision_parts.",
    nodeStandings: [
      { nodeLabel: "Volunteer Operator #114", greenHexes: 4, cleanSurvivals: 2, refusals: 1 },
      { nodeLabel: "Volunteer Operator #208", greenHexes: 1, cleanSurvivals: 1, refusals: 1 },
      { nodeLabel: "Volunteer Operator #377", greenHexes: 0, cleanSurvivals: 1, refusals: 0 },
      { nodeLabel: "Volunteer Operator #519", greenHexes: 0, cleanSurvivals: 2, refusals: 0 },
    ],
  };
}
