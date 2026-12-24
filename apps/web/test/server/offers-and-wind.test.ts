/** What a chassis and the public page learn of offers in lockers (D-92) and of windy crests (D-91). */

import type { EscrowOffer, StructureInstance } from "@revirra/kernel";
import { expect, test } from "vitest";
import { detailStructure } from "../../server/world/web-structure.ts";
import type { WorldKernel } from "../../server/world/world-kernel.ts";
import { HOME_H3, makeKernel } from "./world-fixtures.ts";

const offer = (offerId: string, more: Partial<EscrowOffer> = {}): EscrowOffer => ({ offerId, structureId: "str_1", createdAtEpochMin: 0, sellerAgentId: "unit-02", sellerNodeId: "ceres-bloc", offerItem: "charged_electrolyte", offerQty: 40, requestItem: "copper", requestQty: 15, ...more });

function depotWith(kernel: WorldKernel, escrowOffers: EscrowOffer[]): StructureInstance {
  const depot: StructureInstance = {
    structureId: "str_1", template: "storage_depot", ownerAgentId: "unit-02", ownerNodeId: "ceres-bloc", tier: 1, allowedNodes: [], h3Index: HOME_H3, integrityPct: 100, status: "OPERATIONAL",
    buildStagesTotal: 1, buildStagesDone: 1, buildProgressMin: 15, buildTotalMin: 15, materialCostPaid: {}, locked: false, storedKwh: 0,
    storageInventory: {}, activeBurnFuel: null, offshootProgressHours: 0, escrowOffers,
  };
  kernel.state.structures[depot.structureId] = depot;
  return depot;
}

const OFFERS = /^OFFERS: (.*)$/m;

test("an offer is a gauge of its own, told once and again when it is gone", () => {
  const kernel = makeKernel();
  const depot = depotWith(kernel, [offer("esc_1")]);
  expect(OFFERS.exec(kernel.readTelemetry("unit-01").telemetry)?.[1]).toBe("offer esc_1: 40 kg charged_electrolyte for 15 kg copper, put there by NODE:ceres-bloc, in storage_depot str_1 of NODE:ceres-bloc on this cell");
  expect(kernel.readTelemetry("unit-01").telemetry).not.toMatch(OFFERS);
  depot.escrowOffers = [];
  expect(OFFERS.exec(kernel.readTelemetry("unit-01").telemetry)?.[1]).toBe("none");
});

test("the public view names what anybody could hear, and neither reserved offers nor payments nor a locked store", () => {
  const kernel = makeKernel();
  const depot = depotWith(kernel, [offer("esc_1"), offer("esc_2", { targetNodeId: "mars-trust" }), offer("esc_3", { isPayment: true })]);
  expect(detailStructure(depot, kernel.viewer()).offers).toEqual([{ offerId: "esc_1", gives: "40 kg charged_electrolyte", wants: "15 kg copper", sellerNodeId: "ceres-bloc" }]);
  depot.locked = true;
  expect(detailStructure(depot, kernel.viewer()).offers).toEqual([]);
});

test("a survey names strong wind with what a turbine makes there, and says nothing of ordinary wind", () => {
  const kernel = makeKernel();
  const [near] = kernel.state.cells[HOME_H3]?.neighbors ?? [];
  const survey = (windIndex: number): string => {
    const cell = kernel.state.cells[near ?? ""];
    if (cell) cell.windIndex = windIndex;
    kernel.briefing("unit-01");
    return kernel.readTelemetry("unit-01").telemetry;
  };
  expect(survey(0.8)).toMatch(/strong wind, about \d+ kWh a day for a wind_turbine/);
  expect(survey(0.2)).not.toContain("strong wind");
});
