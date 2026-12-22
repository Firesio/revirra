import type {
  DomainEvent,
  ScoredHighlight,
  SpectatorDiff,
  SpectatorRfEntry,
  WorldState,
} from "../types/index";

const GREEK_ALIASES = [
  "α",
  "β",
  "γ",
  "δ",
  "ε",
  "ζ",
  "η",
  "θ",
  "ι",
  "κ",
  "λ",
  "μ",
  "ν",
  "ξ",
  "π",
  "σ",
  "τ",
  "φ",
  "ψ",
  "ω",
] as const;

export function aliasPrivateChannel(
  state: WorldState,
  channel: string,
): string {
  if (
    channel === "public" ||
    channel === "local" ||
    channel === "node" ||
    channel === "CH-00"
  ) {
    return channel;
  }
  const existing = state.privateChannelAliases[channel];
  if (existing) {
    return existing;
  }
  const count = Object.keys(state.privateChannelAliases).length;
  const letter = GREEK_ALIASES[count % GREEK_ALIASES.length] ?? "α";
  const suffix = count >= GREEK_ALIASES.length ? `-${Math.floor(count / GREEK_ALIASES.length) + 1}` : "";
  const alias = `[PRIVATE CH-${letter}${suffix}]`;
  state.privateChannelAliases[channel] = alias;
  return alias;
}

export function projectSpectatorDiff(
  state: WorldState,
  events: readonly DomainEvent[],
  highlights: readonly ScoredHighlight[],
): SpectatorDiff {
  let exploredHexCount = 0;
  let greenHexCount = 0;
  for (const cell of Object.values(state.cells)) {
    if (cell.discoveredBy !== null) {
      exploredHexCount += 1;
    }
    if (cell.isGreenHex) {
      greenHexCount += 1;
    }
  }
  const rfTransmissions = buildSpectatorRfEntries(state, events);
  return {
    sectorId: state.sectorId,
    subtickCount: state.clock.subtickCount,
    epochMin: state.clock.epochMin,
    exploredHexCount,
    greenHexCount,
    dirtyCells: [...state.dirtyCells],
    dirtyAgents: [...state.dirtyAgents],
    dirtyStructures: [...state.dirtyStructures],
    rfTransmissions,
    highlights: [...highlights],
  };
}

function buildSpectatorRfEntries(
  state: WorldState,
  events: readonly DomainEvent[],
): SpectatorRfEntry[] {
  const entries: SpectatorRfEntry[] = [];
  for (const evt of events) {
    if (evt.type !== "RF_TRANSMITTED" || !evt.agentId || !evt.data) {
      continue;
    }
    const sender = state.agents[evt.agentId];
    const rawChannel = typeof evt.data.channel === "string" ? evt.data.channel : "public";
    const rawScope = parseSpectatorRfScope(evt.data.scope);
    const rawMessage = typeof evt.data.message === "string" ? evt.data.message : "";
    entries.push({
      packetId: evt.eventId,
      fromCallsign: sender ? sender.callsign : evt.agentId,
      scope: rawScope,
      channelDisplay: aliasPrivateChannel(state, rawChannel),
      message: rawMessage,
      epochMin: evt.epochMin,
    });
  }
  return entries;
}

function parseSpectatorRfScope(value: unknown): SpectatorRfEntry["scope"] {
  if (value === "local" || value === "node" || value === "orbital_beacon") {
    return value;
  }
  return "regional";
}
