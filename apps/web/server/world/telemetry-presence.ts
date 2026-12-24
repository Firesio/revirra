/** Who and what stands on the same cell: chassis, structures with their offers, wrecks, plates. */

import { MARK_LABEL, describeTrace, formatAmount, platesHeldBy, sanitizeUntrustedText, type AgentUnit, type CatalogueData, type InscribedPlate, type StructureInstance, type WorldState } from "@revirra/kernel";

const MAX_LISTED = 8;

function listed(items: readonly string[]): string {
  const rest = items.length - MAX_LISTED;
  return items.slice(0, MAX_LISTED).join(" | ") + (rest > 0 ? ` | +${String(rest)} more` : "");
}

export function formatChassisHere(state: WorldState, unit: AgentUnit, { power }: CatalogueData): string {
  const restarts = `, core restarts at ${String(power.restartKwh)} kWh`;
  const peers = Object.values(state.agents).filter((a) => a.agentId !== unit.agentId && a.h3Index === unit.h3Index && a.lifecycleState !== "DESTROYED" && !a.transit);
  return listed(peers.map((a) => `${a.callsign} (${a.agentId}, ${a.loadout}, NODE:${a.nodeId}, ${a.lifecycleState}${a.lifecycleState === "SHUTDOWN" ? restarts : ""})`));
}

function formatStructure(s: StructureInstance): string {
  const facts = [`NODE:${s.ownerNodeId}`, s.status, `${s.integrityPct.toFixed(0)}%`];
  if (s.locked) facts.push("locked");
  if (s.gridTag) facts.push(`grid_tag ${sanitizeUntrustedText(s.gridTag, 32)}`);
  const offers = (s.escrowOffers ?? []).filter((o) => !o.isPayment).slice(0, 4).map((o) => `offer ${o.offerId}: ${String(o.offerQty)} ${o.offerItem} for ${String(o.requestQty)} ${o.requestItem}`);
  return `${s.structureId} ${s.template} ${MARK_LABEL[s.tier]} (${[...facts, ...offers].join(", ")})`;
}

export function formatStructuresHere(state: WorldState, h3Index: string): string {
  return listed(Object.values(state.structures).filter((s) => s.h3Index === h3Index).map(formatStructure));
}

const MAX_TRACES = 6;

/** What others did on this cell, newest first. The key leaves their age out: it alone is no news. */
export function describeTracesHere(state: WorldState, unit: AgentUnit): { text: string; key: string } {
  const others = (state.cells[unit.h3Index]?.traces ?? []).filter((t) => t.byAgentId !== unit.agentId).slice(-MAX_TRACES).reverse();
  return { text: others.map((t) => describeTrace(state, t)).join(" | "), key: others.length === 0 ? "" : JSON.stringify([unit.h3Index, others]) };
}

export function formatWrecksHere(state: WorldState, h3Index: string): string {
  return listed(
    Object.values(state.wrecks)
      .filter((w) => w.h3Index === h3Index)
      .map((w) => `${w.wreckId} (former ${w.formerCallsign}, ${w.recoverableScrapSteel > 0 ? formatAmount("scrap_steel", w.recoverableScrapSteel) : "stripped"})`),
  );
}

const formatPlate = (p: InscribedPlate): string => `${p.plateId} by ${p.makerCallsign}`;

/** Plates in the open or on a structure; the inscription itself is read with `inspect`. */
export function formatPlatesHere(state: WorldState, h3Index: string): string {
  const shelves = Object.values(state.structures).filter((s) => s.h3Index === h3Index);
  return listed([
    ...platesHeldBy(state, { kind: "ground", h3Index }).map(formatPlate),
    ...shelves.flatMap((s) => platesHeldBy(state, { kind: "structure", structureId: s.structureId }).map((p) => `${formatPlate(p)} on ${s.structureId}`)),
  ]);
}

export function formatPlateRack(state: WorldState, unit: AgentUnit): string {
  return listed(platesHeldBy(state, { kind: "unit", unitId: unit.agentId }).map(formatPlate));
}
