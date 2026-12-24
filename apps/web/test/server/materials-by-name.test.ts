/** Whatever lies on Earth can be named in an order, and the briefing names it; anything else is refused. */

import { MATERIALS_ON_EARTH } from "@revirra/kernel";
import { expect, test } from "vitest";
import { MCP_INITIALIZE_INSTRUCTIONS } from "../../server/mcp/instructions.ts";
import { translateMcpToolCall } from "../../server/world/mcp-tool-bridge.ts";
import { deploy, emptyKernel } from "./world-fixtures.ts";

test.each([...MATERIALS_ON_EARTH])("%s can be dug, moved, handed over and asked for by its name", (item) => {
  const kernel = emptyKernel();
  deploy(kernel, "trust-alpha", { loadout: "HAULER" });
  const call = (tool: string, args: Record<string, unknown>) => translateMcpToolCall(tool, args, kernel.state, kernel.state.agents["unit-01"]!);
  expect(call("extract", { material: item, target_kg: 5 })).toMatchObject({ tool: "extract", material: item });
  expect(call("cargo", { op: "withdraw", item, qty: 5, target: "str_00001" })).toMatchObject({ op: "withdraw", item });
  expect(call("give", { item, qty: 5, target: "unit-01" })).toMatchObject({ tool: "give", item });
  expect(call("cargo", { op: "escrow_offer", item: "copper", qty: 5, target: "str_00001", request_item: item, request_qty: 1 })).toMatchObject({ requestItem: item });
  expect(MCP_INITIALIZE_INSTRUCTIONS).toContain(item);
});

test("a name nothing on Earth answers to is refused with the names there are", () => {
  const kernel = emptyKernel();
  deploy(kernel, "trust-alpha", { loadout: "HAULER" });
  const refused = JSON.stringify(translateMcpToolCall("extract", { material: "unobtanium", target_kg: 5 }, kernel.state, kernel.state.agents["unit-01"]!));
  expect(refused).toContain("no material called unobtanium");
  expect(refused).toContain("charged_electrolyte");
});
