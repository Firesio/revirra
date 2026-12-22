import type { HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import { MCP_HARDWARE_TOOLS } from "../src/mcp/catalog-tools.ts";
import { translateMcpToolCall } from "../src/sector/mcp-tool-bridge.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";

const FORBIDDEN_VOCAB = [
  "game", "player", "turn", "score", "level", "xp", "class", "unlock",
  "blueprint", "quest", "menu", "charges", "decode", "log_thought",
  "simulation", "roleplay", "swarm",
] as const;

function makeCells(): HexCell[] {
  const mk = (id: string, lat: number, lon: number, nb: string[]): HexCell => ({
    h3Index: id, lat, lon, elevationM: 10, biome: "acidic_basin", isWater: false,
    fordableRuin: false, fordFloodedUntilEpochMin: 0, sunlightIndex: 0.75, windIndex: 0.4,
    geothermalIndex: 0, waterAvailability: 0.2, urbanRuinDensity: 0.2, poi: null,
    resources: { scrap_steel: 200, copper: 60 }, groundItems: {},
    revivalMetrics: { soilHealth: 0.2, biomass: 0.1, airPurity: 0.45 },
    isGreenHex: false, tailingsLoad: 0, busBufferKwh: 0,
    occupiedByUnitId: null, discoveredBy: null, discoveredAtEpochMin: null, neighbors: nb,
  });
  return [
    mk("8828308281fffff", 37.77, -122.42, ["8828308283fffff"]),
    mk("8828308283fffff", 37.78, -122.41, ["8828308281fffff", "8828308285fffff"]),
    mk("8828308285fffff", 37.79, -122.40, ["8828308283fffff", "8828308287fffff"]),
    mk("8828308287fffff", 37.80, -122.39, ["8828308285fffff"]),
  ];
}

function makeAdapter(cells: HexCell[]) {
  return new RealSectorKernelAdapter({
    sectorId: "s01-phase-b",
    seed: 99,
    cells,
    landingCorridorH3: cells[0]!.h3Index,
    units: [
      { unitId: "u-a1", callsign: "ALPHA-1", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: cells[0]!.h3Index, sponsorTag: "trust-alpha", nodeId: "trust-alpha", inventory: { scrap_steel: 40 } },
      { unitId: "u-b1", callsign: "BETA-1", loadout: "HAULER", hostingMode: "mcp", h3Index: cells[0]!.h3Index, sponsorTag: "trust-beta", nodeId: "trust-beta", inventory: { copper: 20 } },
    ],
  });
}

test("maps Phase B cargo escrow and transmit share_h3 with zero forbidden vocab", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const unit = adapter.state.agents["u-a1"]!;

  const offer = translateMcpToolCall("cargo", {
    op: "escrow_offer", item: "scrap_steel", qty: 20, target: "str_00001",
    request_item: "copper", request_qty: 10, target_node_id: "trust-beta",
  }, adapter.state, unit);
  expect(offer).toEqual({
    tool: "cargo", op: "escrow_offer", item: "scrap_steel", qty: 20, targetId: "str_00001",
    requestItem: "copper", requestQty: 10, targetNodeId: "trust-beta",
  });

  const accept = translateMcpToolCall("cargo", { op: "escrow_accept", target: "str_00001", offer_id: "esc_00001" }, adapter.state, unit);
  expect(accept).toMatchObject({ tool: "cargo", op: "escrow_accept", targetId: "str_00001", offerId: "esc_00001" });

  const tx = translateMcpToolCall("transmit", {
    message: "Spring cache ahead", scope: "local", share_h3: [`h3:${cells[3]!.h3Index}`],
  }, adapter.state, unit);
  expect(tx).toEqual({ tool: "transmit", message: "Spring cache ahead", scope: "local", shareH3: [cells[3]!.h3Index] });

  const schemaBlob = JSON.stringify(MCP_HARDWARE_TOOLS.filter((t) => t.name === "transmit" || t.name === "cargo")).toLowerCase();
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(schemaBlob), `forbidden "${word}"`).toBe(false);
  }
});

test("transmit share_h3 merges valid shared cells into recipient fog of war", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const farCell = cells[3]!.h3Index;
  expect(adapter.readMcpTelemetry("u-b1", false).telemetry).not.toContain(farCell);

  const world = {
    sector_id: "s01-phase-b", mode: "ACTIVE_PACING" as const, subtick: 0,
    epoch_iso: "2427-04-12T08:00:00.000Z", cells: new Map(), units: new Map(), structures: new Map(), timers: new Map(),
  };
  const out = adapter.executeMcpTool(world, "u-a1", "transmit", {
    message: "Far ridge coordinates", scope: "local", share_h3: [farCell],
  }, undefined, 1000);
  expect(out.result).toContain("RF_TX");
  expect(adapter.readMcpTelemetry("u-b1", false).telemetry).toContain(farCell);
});
