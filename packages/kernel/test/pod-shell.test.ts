/** What the pod leaves behind (D-87), and what the power gauge says of ground nobody draws on yet. */

import { expect, test } from "vitest";
import { describePowerHere, stepKernel, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_NORTH, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const DAY = 480;

function landed(): WorldState {
  const state = stepKernel(createFixtureWorld([]), { type: "DEPLOY_UNIT", agent: makeUnit("u", "U-1"), nowMs: 1_000_000 }, CATALOGUE).state;
  state.nextFogAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
  state.nextFrontAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
  return state;
}

test("a new chassis stands beside the shell of its pod, which makes about a third of a solar_pad for some ten days", () => {
  let state = landed();
  const [shell] = Object.values(state.structures);
  expect(shell).toMatchObject({ template: "pod_shell", status: "OPERATIONAL", ownerNodeId: "node-u", h3Index: state.agents.u!.h3Index });
  let kwh = 0;
  for (let i = 0; i < DAY; i += 1) {
    state = stepKernel(state, { type: "SUBTICK", nowMs: 1_000_000 + (i + 1) * 15_000 }, CATALOGUE).state;
    kwh += (Object.values(state.structures)[0]?.outputKw ?? 0) / 20;
  }
  expect(kwh).toBeGreaterThan(2.5);
  expect(kwh).toBeLessThan(6);
  expect(advanceSubticks(state, 8 * DAY).state.structures[shell!.structureId]?.status).toBe("OPERATIONAL");
  expect(advanceSubticks(state, 13 * DAY).state.structures[shell!.structureId]?.status).toBe("FAULTED");
}, 60_000);

test("nobody can build a shell, and no list offers it", () => {
  const refused = runBatch(landed(), "u", 1_001_000, [{ tool: "build", template: "pod_shell" }]).commandResults[0]?.fault?.message ?? "";
  expect(refused).toContain("no structure called pod_shell");
  expect(refused.split("Known:")[1]).not.toContain("pod_shell");
});

test("the gauge reads what the ground holds for each kind of source, and leaves out what is tapped", () => {
  const state = createFixtureWorld([makeUnit("u", "U-1")]);
  const read = (): string => describePowerHere(state, state.agents.u!, CATALOGUE).text;
  state.cells[H3_CENTER]!.resources = { carbon_slag: 960 };
  expect(read()).toContain("the 960 kg carbon_slag here run a slag_burner for 80 h at 4.5 kW");
  expect(read()).toMatch(/untapped on this ground: a solar_pad about \d+ kWh a day/);
  expect(read()).not.toMatch(/geothermal_tap|pod_shell/);
  makeOperationalStructure(state, { structureId: "p", template: "solar_pad", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER });
  expect(read()).not.toContain("a solar_pad about");
  state.agents.u!.h3Index = H3_NORTH;
  expect(read()).toMatch(/a geothermal_tap about \d+ kWh a day/);
  expect(read()).not.toMatch(/should|better|consider/);
});
