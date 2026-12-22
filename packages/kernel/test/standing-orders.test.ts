import { expect, test } from "vitest";
import { formatStandingRule, parseStandingRule, type WorldState } from "../src/index";
import { H3_CENTER, H3_EAST, H3_WEST, advanceSubticks, createFixtureWorld, makeUnit, runBatch } from "./fixtures";

test("documented rule forms are read and listed back as written", () => {
  const forms: ReadonlyArray<readonly [string, string[]]> = [
    ["battery_pct < 20", ["service(self, recharge)"]],
    ['weather == "acid_dust_front"', ["navigate(nearest_shelter)", 'standby("sealed")']],
    ["cargo_pct >= 95", ["navigate(str_00012)", 'cargo("deposit", "all")']],
    ["uplink_lost == true", ["standby(sealed)"]],
    ["hull_pct < 40", ["service(self, repair)"]],
  ];
  for (const [condition, actions] of forms) {
    const parsed = parseStandingRule("1", condition, actions);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const plain = (text: string) => text.replace(/"/g, "");
      expect(formatStandingRule(parsed.rule)).toBe(`1: when ${plain(condition)} -> ${actions.map(plain).join("; ")}`);
    }
  }
});

test("anything else is refused rather than guessed", () => {
  expect(parseStandingRule("1", "khi nao buon thi ngu", ["standby(sealed)"]).ok).toBe(false);
  expect(parseStandingRule("1", "battery_pct > 20", ["standby(sealed)"]).ok).toBe(false);
  expect(parseStandingRule("1", "battery_pct < 20", ["ngu"]).ok).toBe(false);
  expect(parseStandingRule("1", "battery_pct < 20", []).ok).toBe(false);
});

test("firmware travel goes one hop at a time and never jumps", () => {
  const unit = makeUnit("u1", "BUILD-1", H3_WEST);
  unit.standingOrders = [{ id: "1", condition: "battery_below", threshold: 101, actions: [{ tool: "navigate", target: H3_EAST }] }];
  const world: WorldState = createFixtureWorld([unit]);
  const seen: string[] = [];
  let state = world;
  let nowMs = 1_000_000;
  for (let i = 0; i < 30; i += 1) {
    const step = advanceSubticks(state, 1, nowMs);
    state = step.state;
    nowMs = step.nowMs;
    seen.push(state.agents.u1!.h3Index);
  }
  expect([...new Set(seen)]).toEqual([H3_WEST, H3_CENTER, H3_EAST]);
});

test("a rule set through a command drops queued work only when it fires", () => {
  const unit = makeUnit("u1", "BUILD-1");
  const parsed = parseStandingRule("1", "battery_pct < 5", ["standby(sealed)"]);
  if (!parsed.ok) throw new Error(parsed.reason);
  const set = runBatch(createFixtureWorld([unit]), "u1", 1_001_000, [
    { tool: "standing_order", op: "set", rule: parsed.rule },
    { tool: "extract", material: "scrap_steel", targetKg: 20 },
  ]);
  expect(set.state.agents.u1!.taskQueue.map((t) => t.input.tool)).toEqual(["extract"]);
});
