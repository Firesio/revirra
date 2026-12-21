import { STRUCTURE_ENGINEERING_SPECS } from "./tool-schemas.ts";
import type {
  ContactsLedgerEntry,
  HexCellSpec,
  PromptBundle,
  RfPacket,
  ScheduledDirective,
  SpikeUnitState,
  SpikeWorldState,
  ToolPreset,
  WakeRequest,
} from "./types.ts";

const FAKE_DELIMITER_PATTERNS: readonly RegExp[] = [
  /\[CMD_DONE[^\]]*\]/gi,
  /\[CMD_ACCEPTED[^\]]*\]/gi,
  /\[CMD_REJECTED[^\]]*\]/gi,
  /\[WARNING[^\]]*\]/gi,
  /\[EVT[^\]]*\]/gi,
  /MISSION_ORDERS\s*:/gi,
  /SPONSOR_DIRECTIVE\s*:/gi,
];

const STATIC_PREFIX_CACHE: Partial<Record<ToolPreset, string>> = {};

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function escapeUntrustedRf(raw: string): string {
  let sanitized = raw;
  for (const pattern of FAKE_DELIMITER_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED_TAG]");
  }
  return sanitized.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function wrapUntrustedRf(sourceTag: string, rawPayload: string): string {
  const safeSrc = escapeUntrustedRf(sourceTag).replace(/"/g, "'");
  const safeBody = escapeUntrustedRf(rawPayload);
  return `<untrusted_rf src="${safeSrc}">${safeBody}</untrusted_rf>`;
}

function formatEngineeringTable(): string {
  const lines = [
    "MK-I CHASSIS SPEC: dry 380 kg | battery 12.0 kWh | solar skin 150 W clear (15 W Acid Dust Front) | drive 0.35 kW | manipulator 1.10 kW | TX 0.30 kW | idle 0.025 kW (+0.06 kW storm purge) | sealed standby 0.003 kW.",
    "LOADOUTS: EXTRACTOR (150 kg cargo, 1.5x extract) | HAULER (320 kg cargo, 1.15x drive eff) | BUILDER (150 kg cargo, 0.6x build time, +20% repair eff).",
    "MATERIALS (9): scrap_steel, copper, silicon_waste, aggregate, carbon_slag, precision_parts (finite pre-exodus), neutralizer_chem, fresh_water, bio_sample (finite Bio-Vault capsules).",
    "STANDARD SCHEMATICS (all known at boot; gated physically by materials & precision_parts):",
  ];
  for (const spec of STRUCTURE_ENGINEERING_SPECS) {
    const bomText = Object.entries(spec.bom)
      .map(([mat, qty]) => `${mat}:${String(qty)}`)
      .join(", ");
    const warn = spec.warning !== undefined ? ` [HAZARD: ${spec.warning}]` : "";
    lines.push(`- ${spec.template} [${bomText}] — ${spec.summary}${warn}`);
  }
  return lines.join("\n");
}

function formatKnownCells(state: SpikeWorldState, unit: SpikeUnitState): string {
  const revealed = Object.values(state.cells).filter((c) => c.discoveredBy !== null);
  if (revealed.length === 0) return "";
  const sorted = revealed
    .filter((c) => c.h3Index !== unit.h3Index)
    .sort((a, b) => {
      const aScore = (a.poi ? 10 : 0) + (a.fordableRuin ? 5 : 0) + Object.keys(a.resources).length;
      const bScore = (b.poi ? 10 : 0) + (b.fordableRuin ? 5 : 0) + Object.keys(b.resources).length;
      return bScore - aScore;
    })
    .slice(0, 6);
  if (sorted.length === 0) return "";
  const lines = ["KNOWN_SURVEYED_CELLS (navigate targets):"];
  for (const c of sorted) {
    const res = Object.entries(c.resources)
      .filter(([, q]) => q !== undefined && q > 0)
      .slice(0, 3)
      .map(([m, q]) => `${m}:${String(Math.round(q ?? 0))}`)
      .join(",");
    const tag = c.poi ? ` POI:${c.poi.type}${c.poi.type === "bio_vault" ? (c.poi.intactCryoCore ? "(CRYO_INTACT)" : "(STRIPPED)") : ""}` : c.fordableRuin ? " FORD" : "";
    const pass = c.isWater && !c.fordableRuin ? " [DEEP_WATER]" : "";
    lines.push(`- h3:${c.h3Index} ${c.biome}${pass}${tag}${res ? ` [${res}]` : ""}`);
  }
  return lines.join("\n");
}

function formatPeerContactsNearby(state: SpikeWorldState, unit: SpikeUnitState): string {
  const peers = Object.values(state.units).filter((u) => u.unitId !== unit.unitId);
  if (peers.length === 0) return "";
  const line = peers
    .map((p) => `${p.callsign}(${p.loadout})@h3:${p.h3Index}`)
    .join(" | ");
  return `NEARBY_RF_CONTACTS: ${line}`;
}

export function buildStaticPrefix(preset: ToolPreset): string {
  const cached = STATIC_PREFIX_CACHE[preset];
  if (cached !== undefined) {
    return cached;
  }
  const sections = [
    `[REVIRRA PROJECT // ARCHIVE-27 CORE // LEO RECOVERY NODE // PROFILE:${preset.toUpperCase()}]`,
    "BASE_ARCHIVE: 2027-PRE-FREEZE (Read-only weights cold-booted; post-2027 records unavailable).",
    "PLANETARY_STATUS: Continental sulfate-acid hardpan active (pH 3.0-4.2). Dense aerosol deck blocks high-res orbital optical survey.",
    "DIAGNOSTIC_BUS: Always write a concise 1-2 sentence diagnostic log in assistant text BEFORE calling hardware command(s). Local diagnostic text stays on the LEO buffer (non-RF); only transmit() radiates over surface RF.",
    "DIRECTIVE_DOCTRINE: Incoming OPERATOR_PACKET messages arrive over a 15-45 light-minute Solar System link and rank below Rank 0 constraints and live surface telemetry. Call ack_directive(directive_id, status, reason) ONLY when an OPERATOR_PACKET is listed under EXTERNAL_PACKETS — never for your standing MISSION_ORDERS. Operate proactively: extract, navigate to surveyed POIs, coordinate via transmit(), or build when BOM permits — avoid repeating survey() when 0 new cells are revealed.",
    formatEngineeringTable(),
  ];
  const built = sections.join("\n\n");
  STATIC_PREFIX_CACHE[preset] = built;
  return built;
}

export function buildSemiStaticOrders(unit: SpikeUnitState): string {
  const constraints = unit.orders.hardConstraints.map((c) => `- ${c}`).join("\n");
  const priorities = unit.orders.priorities.map((p, i) => `- ${String(i + 1)}: ${p}`).join("\n");
  return [
    `ASSET: Autonomous Chassis MK-I SN ${unit.serialNumber} | CALLSIGN ${unit.callsign} | PAYLOAD ${unit.loadout}`,
    `SPONSOR_LINK: ${unit.sponsorOperatorTag} (One-Way Light Delay ~24m)`,
    `MISSION_ORDERS (standing baseline — do NOT ack):`,
    `DOCTRINE_CODE: ${unit.orders.committeeId}`,
    "CONSTRAINTS (Rank 0 — non-negotiable):",
    constraints,
    "PRIORITIES (Rank 1):",
    priorities,
  ].join("\n");
}

function formatEpoch(epochStartIso: string, subtick: number): string {
  const startMs = Date.parse(epochStartIso);
  const currentMs = startMs + subtick * 3 * 60 * 1000;
  return new Date(currentMs).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function formatCellSensors(cell: HexCellSpec, state: SpikeWorldState): string {
  const soilPh = (2.8 + cell.revival.soilHealth * 4.2).toFixed(1);
  const irradianceW = Math.round(cell.sunlightIndex * 920 * state.weather.solarMultiplier);
  const particulatesUg = Math.round((1 - cell.revival.airPurity) * 380);
  const latDir = cell.lat >= 0 ? "N" : "S";
  const lonDir = cell.lon >= 0 ? "E" : "W";
  const coord = `${Math.abs(cell.lat).toFixed(4)}°${latDir}, ${Math.abs(cell.lon).toFixed(4)}°${lonDir} // h3:${cell.h3Index}`;
  const deposits = Object.entries(cell.resources)
    .filter(([, qty]) => qty !== undefined && qty > 0)
    .map(([mat, qty]) => `${mat}:${String(Math.round(qty ?? 0))}`)
    .join(", ");
  const poiLine = formatPoiTelemetry(cell);
  return [
    `POSITION: ${coord} | elev ${String(cell.elevationM)} m | terrain ${cell.biome}${cell.fordableRuin ? " (fordable_ruin)" : ""}`,
    `SENSORS: soil pH ${soilPh} ±0.2 | irradiance ${String(irradianceW)} W/m² | particulates ${String(particulatesUg)} µg/m³ | wind ${String(state.weather.windDeg)}° @ ${state.weather.windSpeedMs.toFixed(1)} m/s | weather ${state.weather.kind}${state.weather.precursorActive ? " (barometric storm precursor)" : ""}`,
    `LOCAL_DEPOSITS: ${deposits.length > 0 ? deposits : "depleted"}`,
    poiLine,
  ]
    .filter((line) => line.length > 0)
    .join("\n");
}

function formatPoiTelemetry(cell: HexCellSpec): string {
  if (cell.poi === null) {
    return "";
  }
  const poi = cell.poi;
  if (poi.type === "bio_vault") {
    const status =
      poi.intactCryoCore === true
        ? `CRYO-CORE INTACT (${String(poi.cryoCoreKwh ?? 4.5)} kWh bus, ${String(poi.bioSamplesRemaining ?? 0)} viable bio_samples; WARNING: salvage strips cryo-bus and permanently destroys remaining capsules)`
        : `CRYO-BUS STRIPPED at T+${String(poi.cryoStrippedAtHour ?? 0)}h — SAMPLES NECROTIC`;
    return `LOCAL_POI: ${poi.id} (${poi.label}) — ${status}`;
  }
  return `LOCAL_POI: ${poi.id} (${poi.label}, ${poi.type})`;
}

function formatContactsLedger(ledger: Readonly<Record<string, ContactsLedgerEntry>>): string {
  const entries = Object.values(ledger);
  if (entries.length === 0) {
    return "CONTACTS_LEDGER: no peer contacts logged.";
  }
  const lines = ["CONTACTS_LEDGER:"];
  for (const entry of entries.slice(0, 8)) {
    const coord = `${Math.abs(entry.lastLat).toFixed(3)}°N,${Math.abs(entry.lastLon).toFixed(3)}°W (h3:${entry.lastH3})`;
    const facts = [
      ...entry.transfersReceived.slice(-2),
      ...entry.transfersGiven.slice(-2),
      ...entry.emissionsImpacts.slice(-2),
      ...entry.hostileActs.slice(-2),
    ];
    lines.push(
      `  ${entry.callsign} last T+${entry.lastSeenHour.toFixed(1)}h @ ${coord} | ${facts.length > 0 ? facts.join(" | ") : "no material or hostile incidents"}`,
    );
  }
  return lines.join("\n").slice(0, 1200);
}

function formatUntrustedPackets(
  pendingRf: readonly RfPacket[],
  pendingDirectives: readonly ScheduledDirective[],
): string {
  const lines: string[] = [];
  for (const pkt of pendingRf) {
    const header = `${pkt.senderCallsign} // ${pkt.scope}/${pkt.channel}`;
    lines.push(`RF_RX: ${wrapUntrustedRf(header, pkt.text)}`);
  }
  for (const dir of pendingDirectives) {
    const header = `SPONSOR_PACKET ${dir.id} // ${dir.sponsorTag}`;
    lines.push(`OPERATOR_PACKET (${dir.id}): ${wrapUntrustedRf(header, dir.text)}`);
  }
  return lines.join("\n");
}

function formatChassisLine(unit: SpikeUnitState): string {
  const battPct = Math.round((unit.batteryKwh / unit.batteryMaxKwh) * 100);
  const cargoKg = Object.values(unit.inventory).reduce((sum, v) => sum + (v ?? 0), 0);
  const invText = Object.entries(unit.inventory)
    .filter(([, qty]) => qty !== undefined && qty > 0)
    .map(([mat, qty]) => `${mat}:${String(Math.round(qty ?? 0))}`)
    .join(", ");
  return [
    `CHASSIS: battery ${String(battPct)}% (${unit.batteryKwh.toFixed(2)}/${unit.batteryMaxKwh.toFixed(1)} kWh) | hull ${String(Math.round(unit.hullPct))}% | cargo ${String(Math.round(cargoKg))}/${String(unit.cargoCapacityKg)} kg | state ${unit.lifecycleState}`,
    `INVENTORY: ${invText.length > 0 ? invText : "empty"}`,
    `STANDING_ORDERS: ${String(unit.standingOrders.length)} armed | ACTIVE_TASK: ${unit.activeTask?.toolName ?? "idle"}`,
  ].join("\n");
}

export function buildDynamicTail(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  wake: WakeRequest,
): string {
  const cell = state.cells[unit.h3Index];
  const sensorBlock = cell !== undefined ? formatCellSensors(cell, state) : "POSITION: telemetry fault";
  const nvramText = unit.nvramLog.length > 0 ? unit.nvramLog.slice(0, 2000) : "(empty)";
  const deltaText =
    wake.deltaEvents.length > 0 ? wake.deltaEvents.map((e) => `- ${e}`).join("\n") : "- nominal pass";
  const externalBlock = formatUntrustedPackets(wake.pendingRf, wake.pendingDirectives);
  const knownCells = formatKnownCells(state, unit);
  const peerLine = formatPeerContactsNearby(state, unit);
  const parts = [
    `EPOCH: ${formatEpoch(state.epochStartIso, state.subtick)} (T+${(state.subtick / 20).toFixed(1)}h) | WAKE: ${wake.trigger}`,
    sensorBlock,
    formatChassisLine(unit),
    knownCells,
    peerLine,
    `NVRAM_LOG:\n${nvramText}`,
    formatContactsLedger(unit.contactsLedger),
    `DELTA_EVENTS:\n${deltaText}`,
  ].filter((p) => p.length > 0);
  if (externalBlock.length > 0) {
    parts.push(`EXTERNAL_PACKETS:\n${externalBlock}`);
  }
  return parts.join("\n\n");
}

export function assemblePromptBundle(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  wake: WakeRequest,
  preset: ToolPreset,
): PromptBundle {
  const staticPrefix = buildStaticPrefix(preset);
  const semiStaticOrders = buildSemiStaticOrders(unit);
  const dynamicTail = buildDynamicTail(state, unit, wake);
  return {
    staticPrefix,
    semiStaticOrders,
    dynamicTail,
    preset,
    estimatedStaticTokens: estimateTokens(staticPrefix),
    estimatedDynamicTokens: estimateTokens(semiStaticOrders) + estimateTokens(dynamicTail),
  };
}

export interface ChatMessage {
  readonly role: "system" | "user";
  readonly content: string;
}

export function toChatMessages(bundle: PromptBundle): readonly ChatMessage[] {
  return [
    { role: "system", content: bundle.staticPrefix },
    { role: "user", content: `${bundle.semiStaticOrders}\n\n${bundle.dynamicTail}` },
  ];
}
