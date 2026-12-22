import { expect, test } from "vitest";
import { MCP_TOOLS } from "../../server/mcp/catalog-tools.ts";
import { translateMcpToolCall } from "../../server/world/mcp-tool-bridge.ts";
import type { WorldKernel } from "../../server/world/world-kernel.ts";
import { FAR_H3, FORBIDDEN_VOCAB, deploy, emptyKernel } from "./world-fixtures.ts";

/** `unit-01` (trust-alpha) and `unit-02` (trust-beta) at the landing hex. */
function makeAdapter(): WorldKernel {
  const kernel = emptyKernel();
  deploy(kernel, "trust-alpha", { loadout: "SURVEYOR" });
  deploy(kernel, "trust-beta", { loadout: "HAULER" });
  kernel.state.agents["unit-01"]!.inventory = { scrap_steel: 40 };
  kernel.state.agents["unit-02"]!.inventory = { copper: 20 };
  return kernel;
}

test("maps Phase B cargo escrow and transmit share_h3 with zero forbidden vocab", () => {
  const adapter = makeAdapter();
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
    message: "Spring cache ahead", scope: "local", share_h3: [`h3:${FAR_H3}`],
  }, adapter.state, unit);
  expect(tx).toEqual({ tool: "transmit", message: "Spring cache ahead", scope: "local", shareH3: [FAR_H3] });

  const schemaBlob = JSON.stringify(MCP_TOOLS.filter((t) => t.name === "transmit" || t.name === "cargo")).toLowerCase();
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(schemaBlob), `forbidden "${word}"`).toBe(false);
  }
});

test("transmit share_h3 merges valid shared cells into recipient fog of war", () => {
  const adapter = makeAdapter();
  const farCell = FAR_H3;
  expect(adapter.readTelemetry("unit-02").telemetry).not.toContain(farCell);

  const out = adapter.executeTool("unit-01", "transmit", {
    message: "Far ridge coordinates", scope: "local", share_h3: [farCell],
  }, undefined, 1000);
  expect(out.result).toContain("RF_TX");
  expect(adapter.readTelemetry("unit-02").telemetry).toContain(farCell);
});
