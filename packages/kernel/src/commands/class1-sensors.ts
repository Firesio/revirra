import { formatWgs84, collectHexRing } from "../helpers/hex-math";
import {
  MARK_LABEL,
  canNodeAccessStructure,
  emitEvent,
  markDirtyAgent,
  markDirtyCell,
  sanitizeUntrustedText,
  wrapUntrustedRf,
} from "../helpers/state-utils";
import { computeChassisStats } from "../helpers/chassis-math";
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
  let newlyRevealed = 0;
  for (const h3 of h3List) {
    const cell = state.cells[h3];
    if (!cell) {
      continue;
    }
    if (cell.discoveredBy === null) {
      cell.discoveredBy = agent.agentId;
      cell.discoveredAtEpochMin = state.clock.epochMin;
      newlyRevealed += 1;
      markDirtyCell(state, h3);
    }
  }
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "SURVEY_COMPLETED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} surveyed ${h3List.length} cells (${newlyRevealed} newly mapped)`,
  });
  return {
    tool: "survey",
    ok: true,
    summary: `[SURVEY] ${h3List.length} cells scanned (${newlyRevealed} revealed)`,
    data: { scannedH3: h3List, newlyRevealed },
  };
}

export function handleInspect(
  state: WorldState,
  agent: AgentUnit,
  input: InspectInput,
  events: DomainEvent[],
): CommandExecutionResult {
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - 0.008);
  markDirtyAgent(state, agent.agentId);
  const report = buildInspectReport(state, agent, input.targetId);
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
): string {
  const wreck = state.wrecks[targetId];
  if (wreck) {
    return `[INSPECT WRECK ${wreck.wreckId}] former SN ${wreck.formerSerial} (${wreck.formerCallsign}) · scrap_steel ${wreck.recoverableScrapSteel} kg · retrofits [${wreck.auxRetrofits.join(", ") || "none"}]`;
  }
  const s = state.structures[targetId];
  if (s) {
    return buildStructureReport(s, agent);
  }
  const plate = state.plates[targetId];
  if (plate) {
    return buildPlateReport(state, plate);
  }
  const peer = state.agents[targetId];
  if (peer) {
    return `[INSPECT ${peer.callsign}] id ${peer.agentId} · NODE:${peer.nodeId} · SN ${peer.serialNumber} · ${peer.loadout} · state ${peer.lifecycleState} · hull ${peer.chassis.hullPct.toFixed(0)}%`;
  }
  const cell = state.cells[targetId] ?? state.cells[agent.h3Index];
  if (cell?.poi) {
    return buildPoiInspectReport(state, cell.h3Index, cell.lat, cell.lon, cell.poi);
  }
  return `[INSPECT] no diagnostic signature for ${targetId}`;
}

function buildPlateReport(state: WorldState, plate: InscribedPlate): string {
  const ageHours = Math.round((state.clock.epochMin - plate.createdAtEpochMin) / 60);
  const lineage = plate.parentPlateId ? `copied after ${plate.parentPlateId}, ${plate.generation} removed from the first` : "original";
  const header = `[INSPECT PLATE ${plate.plateId}] made by ${plate.makerCallsign} (NODE:${plate.makerNodeId}) ~${ageHours}h ago · ${lineage} · condition ${plate.integrityPct.toFixed(0)}%`;
  return `${header}\n${wrapUntrustedRf(`plate ${plate.plateId}`, plate.text)}`;
}

function buildStructureReport(s: StructureInstance, reader: AgentUnit): string {
  const lines = [
    `[INSPECT ${s.structureId}] ${s.template} ${MARK_LABEL[s.tier]} · NODE:${s.ownerNodeId} · status ${s.status} (${s.buildStagesDone}/${s.buildStagesTotal}) · integrity ${s.integrityPct.toFixed(0)}% · ${s.locked ? "locked" : "unlocked"}`,
  ];
  if (s.gridTag) lines.push(`grid_tag ${sanitizeUntrustedText(s.gridTag, 32)}`);
  if (s.allowedNodes.length > 0) lines.push(`allow_nodes ${s.allowedNodes.join(", ")}`);
  if (canNodeAccessStructure(reader, s)) {
    const stock = Object.entries(s.storageInventory).map(([item, qty]) => `${item} ${qty}`);
    if (stock.length > 0) lines.push(`stored: ${stock.join(", ")}`);
    if (s.storedKwh > 0) lines.push(`charge ${s.storedKwh.toFixed(1)} kWh`);
  }
  for (const offer of s.escrowOffers ?? []) {
    const reserved = offer.targetNodeId ? ` (reserved for NODE:${offer.targetNodeId})` : "";
    lines.push(`offer ${offer.offerId}: ${offer.offerQty} ${offer.offerItem} for ${offer.requestQty} ${offer.requestItem}${reserved}`);
  }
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
  return `[INSPECT POI ${poi.type} @ ${coords}] precision_parts_cache=${poi.precisionPartsCache ?? 0}`;
}
