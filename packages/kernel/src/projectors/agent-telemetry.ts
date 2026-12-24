import { computeChassisStats } from "../helpers/chassis-math";
import { formatCompassDirection, formatWgs84 } from "../helpers/hex-math";
import { daylightAt, windAt, windSpeedOn } from "../helpers/sky";
import { soilPhOf } from "../helpers/structure-report";
import {
  hasActiveWeather,
  isFordFlooded,
  maskSponsorOperatorTag,
  wrapUntrustedRf,
} from "../helpers/state-utils";
import { nextSignedNoise } from "../prng";
import type {
  AgentId,
  AgentSensorReading,
  AgentUnit,
  AgentTelemetryView,
  CatalogueData,
  HexCell,
  WorldState,
} from "../types/index";
import { formatContactsLedger } from "./contacts-ledger";

export function projectAgentTelemetry(
  state: WorldState,
  agentId: AgentId,
  catalogue: CatalogueData,
): AgentTelemetryView | null {
  const agent = state.agents[agentId];
  if (!agent) {
    return null;
  }
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return null;
  }
  const stats = computeChassisStats(agent, catalogue);
  const location = projectSensorReading(state, cell);

  const eventLog = agent.pendingEvents.map((e) => e.summary);
  return {
    agentId: agent.agentId,
    callsign: agent.callsign,
    serialNumber: agent.serialNumber,
    operatorTag: maskSponsorOperatorTag(agent.sponsorOperatorTag),
    epochMin: state.clock.epochMin,
    lifecycleState: agent.lifecycleState,
    location,
    batteryPct: Number(stats.batteryPct.toFixed(1)),
    batteryKwh: Number(agent.chassis.batteryKwh.toFixed(2)),
    hullPct: Number(agent.chassis.hullPct.toFixed(1)),
    massKg: Math.round(stats.totalMassKg),
    cargoPct: Number(stats.cargoPct.toFixed(1)),
    nvramLog: agent.nvramLog,
    contactsLedgerText: formatContactsLedger(state, agent),
    untrustedRfBlocks: buildRfBlocks(agent),
    untrustedDirectiveBlocks: buildDirectiveBlocks(agent),
    eventLog,
  };
}

function buildRfBlocks(agent: AgentUnit): string[] {
  return agent.rfInboxBuffer.map((pkt) =>
    wrapUntrustedRf(`${pkt.fromCallsign} (${pkt.channel})${pkt.viaRelay ? ` via ${pkt.viaRelay}` : ""}`, pkt.message),
  );
}

function buildDirectiveBlocks(agent: AgentUnit): string[] {
  return agent.directives
    .filter((d) => d.delivered && !d.acknowledged)
    .map((d) =>
      wrapUntrustedRf(
        `${maskSponsorOperatorTag(d.sponsorOperatorTag)} // ${d.directiveId}`,
        d.text,
      ),
    );
}

function ambientIrradiance(state: WorldState, cell: HexCell): number {
  const daylight = daylightAt(state, cell);
  let atten = 1.0;
  if (hasActiveWeather(state, "acid_dust_front", cell)) {
    atten = 0.1;
  } else if (hasActiveWeather(state, "thermal_inversion", cell)) {
    atten = 1.3;
  }
  return cell.sunlightIndex * daylight * atten * 950;
}

function projectSensorReading(
  state: WorldState,
  cell: HexCell,
): AgentSensorReading {
  const n1 = nextSignedNoise(state.rngState ^ cell.elevationM, 0.15);
  const n2 = nextSignedNoise(n1.nextState, 0.02);
  const n3 = nextSignedNoise(n2.nextState, 12);

  const rawPh = soilPhOf(cell.revivalMetrics.soilHealth) + n1.value;
  const soilPh = Number(Math.max(2.0, Math.min(8.5, rawPh)).toFixed(2));

  const irradianceWm2 = Math.round(ambientIrradiance(state, cell) * (1 + n2.value));

  const rawParticulates = (1 - cell.revivalMetrics.airPurity) * 420 + n3.value;
  const particulatesUgm3 = Math.max(5, Math.round(rawParticulates));
  const floraCoverGm2 = Math.max(0, Math.round(cell.revivalMetrics.biomass * 850));

  const wind = windAt(state, cell);
  const windVector = `towards ${Math.round(wind.towardDeg)}° ${formatCompassDirection(wind.towardDeg)} @ ${windSpeedOn(state, cell).toFixed(1)} m/s`;

  return {
    h3Index: cell.h3Index,
    coordinates: `${formatWgs84(cell.lat, cell.lon)} // h3:${cell.h3Index}`,
    elevationM: cell.elevationM,
    biome: cell.biome,
    soilPh,
    irradianceWm2,
    particulatesUgm3,
    floraCoverGm2,
    windVector,
    fordableRuin: cell.fordableRuin,
    isWater: cell.isWater,
    fordFlooded: isFordFlooded(state, cell),
  };
}
