import { ALL_MATERIALS, CLASS_0_TOOLS, CLASS_1_TOOLS, CLASS_2_TOOLS, LOADOUT_IDS, RETROFIT_IDS } from "@revirra/kernel";
import { expect, test } from "vitest";
import { CATALOGUE, SKILLS, TOOL_PRESETS, catalogueSchema, toolsSchema } from "../src/index.ts";

const GAME_WORDS = /\b(game|games|player|players|turn|turns|score|scores|level|levels|xp|class|classes|unlock|unlocks|unlocked|blueprint|blueprints|quest|quests|menu|menus|charges|credits|hp|build complete)\b/i;
/** Plates move by a command the kernel knows and agents reach through `cargo`, `give` and `dismantle`. */
const INTERNAL_TOOLS: readonly string[] = ["move_plate"];

test("covers every id the kernel knows", () => {
  expect(Object.keys(CATALOGUE.materials)).toEqual([...ALL_MATERIALS]);
  expect(Object.keys(CATALOGUE.loadouts)).toEqual([...LOADOUT_IDS]);
  expect(Object.keys(CATALOGUE.retrofits)).toEqual([...RETROFIT_IDS]);
  expect(Object.keys(CATALOGUE.designs)).toHaveLength(18);
});

test("only the four advanced structures are gated by precision_parts", () => {
  const gated = Object.values(CATALOGUE.designs).flatMap((d) => (d.bom.precision_parts ? [[d.id, d.bom.precision_parts]] : []));
  expect(Object.fromEntries(gated)).toEqual({ wind_turbine: 2, battery_bank: 2, sensor_mast: 1, auto_digger: 1 });
});

test("publishes exactly the kernel's commands as tools, in two presets", () => {
  const commands = [...CLASS_0_TOOLS, ...CLASS_1_TOOLS, ...CLASS_2_TOOLS].filter((t) => !INTERNAL_TOOLS.includes(t));
  expect(SKILLS.map((s) => s.name).sort()).toEqual([...commands].sort());
  expect(TOOL_PRESETS.basic).toHaveLength(13);
  expect(TOOL_PRESETS.standard).toHaveLength(21);
  expect(SKILLS.map((s) => s.name)).not.toEqual(expect.arrayContaining(["decode", "log_thought"]));
});

test("no name or description reads like a game", () => {
  expect(JSON.stringify([Object.values(CATALOGUE.designs).map((d) => d.name), SKILLS])).not.toMatch(GAME_WORDS);
});

test("the wait tool names what a chassis draws while it waits", () => {
  const { description } = SKILLS.find((s) => s.name === "standby")!;
  expect(description).toContain(`'normal' draws ${String(CATALOGUE.power.idleKw)} kW, 'sealed' ${String(CATALOGUE.power.sealedKw)} kW`);
});

test("rejects a dead field, a misfiled entry and a preset naming nothing", () => {
  const solar = CATALOGUE.designs["solar_pad"];
  expect(catalogueSchema.safeParse({ ...CATALOGUE, designs: { solar_pad: { ...solar, parameters: {} } } }).success).toBe(false);
  expect(catalogueSchema.safeParse({ ...CATALOGUE, designs: { other: solar } }).success).toBe(false);
  expect(toolsSchema.safeParse({ presets: { basic: [], standard: ["decode"] }, skills: [] }).success).toBe(false);
});
