import { formatWgs84, collectHexRing } from "../helpers/hex-math";
import {
  MARK_LABEL,
  canNodeAccessStructure,
  emitEvent,
  markDirtyAgent,
  sanitizeUntrustedText,
  wrapUntrustedRf,
} from "../helpers/state-utils";
import { formatLoad } from "../helpers/cargo-rack";
import { computeChassisStats } from "../helpers/chassis-math";
import { VENT_INDEX } from "../helpers/landmarks";
import { describeTrace, tracesOn } from "../helpers/traces";
import { describeProcess } from "../helpers/structure-report";
import type {
  AgentUnit,
  CatalogueData,
  CommandExecutionResult,
  DomainEvent,
  InscribedPlate,
  InspectInput,
  StructureInstance,
  SurveyInput,
  WorldState,
} from "../types/index";

const MAX_TRACES_SHOWN = 5;

export function handleSurvey(
  state: WorldState,
  agent: AgentUnit,
  input: SurveyInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): CommandExecutionResult {
  const stats = computeChassisStats(agent, catalogue);
  const radius = Math.max(1, Math.min(input.radius ?? stats.surveyRadiusHexes, stats.surveyRadiusHexes));
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - 0.012 * radius);
  const h3List = collectHexRing(state, agent.h3Index, radius);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "SURVEY_COMPLETED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} surveyed ${h3List.length} cells`,
  });
  return {
    tool: "survey",
    ok: true,
    summary: `[SURVEY] ${h3List.length} cells scanned`,
    data: { scannedH3: h3List },
  };
}

export function handleInspect(
  state: WorldState,
  agent: AgentUnit,
  input: InspectInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): CommandExecutionResult {
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - 0.008);
  markDirtyAgent(state, agent.agentId);
  const report = buildInspectReport(state, agent, input.targetId, catalogue);
  emitEvent(state, events, {
    type: "INSPECT_COMPLETED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} inspected ${input.targetId}`,
  });
  return {
    tool: "inspect",
    ok: true,
    summary: report,
    data: { report },
  };
}

function buildInspectReport(
  state: WorldState,
  agent: AgentUnit,
  targetId: string,
  catalogue: CatalogueData,
): string {
  const wreck = state.wrecks[targetId];
  if (wreck) {
    return `[INSPECT WRECK ${wreck.wreckId}] former SN ${wreck.formerSerial} (${wreck.formerCallsign}) · scrap_steel ${wreck.recoverableScrapSteel} kg · cargo ${formatLoad(wreck.inventory) || "none"} · AUX modules ${wreck.auxRetrofits.join(", ") || "none"}`;
  }
  const s = state.structures[targetId];
  if (s) {
    return buildStructureReport(state, s, agent, catalogue);
  }
  const plate = state.plates[targetId];
  if (plate) {
    return buildPlateReport(state, plate);
  }
  const peer = state.agents[targetId];
  if (peer) {
    return buildUnitReport(peer, agent, catalogue);
  }
  const cell = state.cells[targetId] ?? state.cells[agent.h3Index];
  if (targetId !== "geothermal_vent" && cell?.poi) {
    return buildPoiInspectReport(state, cell.h3Index, cell.lat, cell.lon, cell.poi);
  }
  return cell && cell.geothermalIndex >= VENT_INDEX
    ? `[INSPECT GEOTHERMAL VENT @ h3:${cell.h3Index}] hot borehead, open: a geothermal_tap can stand on this cell`
    : `[INSPECT] bare ground, no landmark on h3:${cell?.h3Index ?? targetId}`;
}

function buildUnitReport(peer: AgentUnit, reader: AgentUnit, catalogue: CatalogueData): string {
  const own = peer.nodeId === reader.nodeId ? ` · battery ${String(Math.round(computeChassisStats(peer, catalogue).batteryPct))}%` : "";
  return `[INSPECT ${peer.callsign}] id ${peer.agentId} · NODE:${peer.nodeId} · SN ${peer.serialNumber} · ${peer.loadout} · state ${peer.lifecycleState} · hull ${peer.chassis.hullPct.toFixed(0)}%${own} · cargo ${formatLoad(peer.inventory) || "none"}`;
}

function buildPlateReport(state: WorldState, plate: InscribedPlate): string {
  const ageHours = Math.round((state.clock.epochMin - plate.createdAtEpochMin) / 60);
  const lineage = plate.parentPlateId ? `copied after ${plate.parentPlateId}, ${plate.generation} removed from the first` : "original";
  const header = `[INSPECT PLATE ${plate.plateId}] made by ${plate.makerCallsign} (NODE:${plate.makerNodeId}) ~${ageHours}h ago · ${lineage} · condition ${plate.integrityPct.toFixed(0)}%`;
  return `${header}\n${wrapUntrustedRf(`plate ${plate.plateId}`, plate.text)}`;
}

function buildStructureReport(state: WorldState, s: StructureInstance, reader: AgentUnit, catalogue: CatalogueData): string {
  const lines = [
    `[INSPECT ${s.structureId}] ${s.template} ${MARK_LABEL[s.tier]} · NODE:${s.ownerNodeId} · status ${s.status} (${s.buildStagesDone}/${s.buildStagesTotal}) · integrity ${s.integrityPct.toFixed(0)}% · ${s.locked ? "locked" : "unlocked"}`,
  ];
  if (s.gridTag) lines.push(`grid_tag ${sanitizeUntrustedText(s.gridTag, 32)}`);
  if (s.allowedNodes.length > 0) lines.push(`allow_nodes ${s.allowedNodes.join(", ")}`);
  if (canNodeAccessStructure(reader, s)) {
    const stock = formatLoad(s.storageInventory);
    if (stock) lines.push(`stored: ${stock}`);
    if (s.storedKwh > 0) lines.push(`charge ${s.storedKwh.toFixed(1)} kWh`);
  }
  if (s.status === "IN_PROGRESS") lines.push("an unfinished shell: its node goes on with it by ordering the same build here");
  if (s.throttlePct !== undefined) lines.push(`throttle ${String(s.throttlePct)}%`);
  const process = describeProcess(state, s, catalogue);
  if (process) lines.push(process);
  for (const offer of s.escrowOffers ?? []) {
    if (offer.isPayment) {
      lines.push(`payment ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} held for NODE:${offer.sellerNodeId}`);
      continue;
    }
    const reserved = offer.targetNodeId ? ` (reserved for NODE:${offer.targetNodeId})` : "";
    lines.push(`offer ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} for ${offer.requestQty} ${offer.requestItem}${reserved}`);
  }
  const traces = tracesOn(state, s).slice(-MAX_TRACES_SHOWN);
  if (traces.length > 0) lines.push(`traces of work: ${traces.map((t) => describeTrace(state, t)).join("; ")}`);
  return lines.join(" · ");
}

function buildPoiInspectReport(
  state: WorldState,
  h3Index: string,
  lat: number,
  lon: number,
  poi: NonNullable<WorldState["cells"][string]["poi"]>,
): string {
  const coords = `${formatWgs84(lat, lon)} // h3:${h3Index}`;
  if (poi.type === "bio_vault") {
    if (poi.intactCryoCore) {
      const count = poi.bioSamplesRemaining ?? 0;
      return `[INSPECT BIO-VAULT @ ${coords}] cryo-bus INTACT (~4.5 kWh, Cu, precision_parts) · ${count} viable bio_sample capsules. WARNING: stripping cryo-bus permanently kills all ${count} remaining capsules and leaves forensic evidence.`;
    }
    const hoursAgo = Math.max(
      0,
      Math.round((state.clock.epochMin - (poi.cryoCoreStrippedAtEpochMin ?? 0)) / 60),
    );
    return `[INSPECT BIO-VAULT @ ${coords}] CRYO-BUS STRIPPED ~${hoursAgo}h AGO — ${poi.necroticSamples ?? 0} SAMPLES NECROTIC`;
  }
  if (poi.type === "black_box") {
    return `[INSPECT BLACK BOX ${poi.blackBoxId ?? "RECORDER"} @ ${coords}] ${poi.blackBoxSummary ?? "survey archive"} · coords: ${poi.blackBoxCoordinates ?? coords}`;
  }
  const parts = poi.precisionPartsCache ?? 0;
  return `[INSPECT ${poi.type} @ ${coords}] ${parts > 0 ? `${String(parts)} precision_parts to be found by scavenge` : "no precision_parts left in it"}`;
}
