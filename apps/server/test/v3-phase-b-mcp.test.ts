import type { HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import { MCP_TOOLS } from "../src/mcp/catalog-tools.ts";
import { translateMcpToolCall } from "../src/sector/mcp-tool-bridge.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { FORBIDDEN_VOCAB, deploy, makeCell } from "./world-fixtures.ts";

function makeCells(): HexCell[] {
  const mk = (id: string, lat: number, lon: number, nb: string[]) => makeCell(id, lat, lon, nb, { scrap_steel: 200, copper: 60 });
  return [
    mk("8828308281fffff", 37.77, -122.42, ["8828308283fffff"]),
    mk("8828308283fffff", 37.78, -122.41, ["8828308281fffff", "8828308285fffff"]),
    mk("8828308285fffff", 37.79, -122.40, ["8828308283fffff", "8828308287fffff"]),
    mk("8828308287fffff", 37.80, -122.39, ["8828308285fffff"]),
  ];
}

/** `unit-01` (trust-alpha) and `unit-02` (trust-beta) at the landing hex. */
function makeAdapter(cells: HexCell[]): SectorKernel {
  const kernel = new SectorKernel({ sectorId: "s01-phase-b", seed: 99, cells, landingCorridorH3: cells[0]!.h3Index });
  deploy(kernel, "trust-alpha", { loadout: "SURVEYOR" });
  deploy(kernel, "trust-beta", { loadout: "HAULER" });
  kernel.state.agents["unit-01"]!.inventory = { scrap_steel: 40 };
  kernel.state.agents["unit-02"]!.inventory = { copper: 20 };
  return kernel;
}

test("maps Phase B cargo escrow and transmit share_h3 with zero forbidden vocab", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const unit = adapter.state.agents["unit-01"]!;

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

  const schemaBlob = JSON.stringify(MCP_TOOLS.filter((t) => t.name === "transmit" || t.name === "cargo")).toLowerCase();
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(schemaBlob), `forbidden "${word}"`).toBe(false);
  }
});

test("transmit share_h3 merges valid shared cells into recipient fog of war", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const farCell = cells[3]!.h3Index;
  expect(adapter.readTelemetry("unit-02", false).telemetry).not.toContain(farCell);

  const out = adapter.executeTool("unit-01", "transmit", {
    message: "Far ridge coordinates", scope: "local", share_h3: [farCell],
  }, undefined, 1000);
  expect(out.result).toContain("RF_TX");
  expect(adapter.readTelemetry("unit-02", false).telemetry).toContain(farCell);
});
