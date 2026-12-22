import { expect, it } from "vitest";
import { createDemoBootstrap } from "../src/demo-sector.js";
import { resolveConstructionStage } from "../src/structure-stages.js";
import { resolveUnitVisualState } from "../src/unit-visual-variants.js";

it("maps structure progress to discrete 0/25/50/75/100 construction stages", () => {
  expect(resolveConstructionStage({ id: "s1", template: "solar_pad", ownerUnitId: "u1", status: "IN_PROGRESS", progressPct: 0 })).toBe(0);
  expect(resolveConstructionStage({ id: "s1", template: "solar_pad", ownerUnitId: "u1", status: "IN_PROGRESS", progressPct: 28 })).toBe(25);
  expect(resolveConstructionStage({ id: "s1", template: "solar_pad", ownerUnitId: "u1", status: "IN_PROGRESS", progressPct: 55 })).toBe(50);
  expect(resolveConstructionStage({ id: "s1", template: "solar_pad", ownerUnitId: "u1", status: "IN_PROGRESS", progressPct: 88 })).toBe(75);
  expect(resolveConstructionStage({ id: "s1", template: "solar_pad", ownerUnitId: "u1", status: "OPERATIONAL", progressPct: 100 })).toBe(100);
});

it("resolves robot power, damage, and retrofit visual states cleanly", () => {
  const boot = createDemoBootstrap();
  const base = boot.units[0];
  const cell0 = boot.cells[0];
  expect(base).toBeDefined();
  expect(cell0).toBeDefined();
  if (!base || !cell0) return;
  const poweredCell = {
    ...cell0,
    structures: [{ id: "st-pow", template: "solar_pad" as const, ownerUnitId: base.unitId, status: "OPERATIONAL" as const }],
  };
  const charging = resolveUnitVisualState({ ...base, batteryKwh: 6, batteryMaxKwh: 12, hullPct: 90, visor: "active", auxRetrofits: ["solar_canopy", null] }, poweredCell, 0.5);
  expect(charging.powerTier).toBe("charging");
  expect(charging.damageTier).toBe("intact");
  expect(charging.retrofits).toEqual(["solar_canopy"]);

  const crit = resolveUnitVisualState({ ...base, batteryKwh: 0, batteryMaxKwh: 12, hullPct: 30, visor: "blackout", auxRetrofits: ["acid_plating", "high_gain_rf"] }, undefined, 0.1);
  expect(crit.powerTier).toBe("blackout");
  expect(crit.damageTier).toBe("critical");
  expect(crit.retrofits).toEqual(["acid_plating", "high_gain_rf"]);

  const low = resolveUnitVisualState({ ...base, batteryKwh: 2, batteryMaxKwh: 12, hullPct: 60, visor: "low-power" }, undefined, 0.5);
  expect(low.powerTier).toBe("low");
  expect(low.damageTier).toBe("light");
});
