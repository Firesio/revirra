import type { CommandExecutionResult } from "./commands";
import type { WakeTriggerKind } from "./materials";
import type {
  AgentId,
  DomainEvent,
  H3Index,
  HexCell,
  ScoredHighlight,
  StructureId,
  WorldState,
} from "./world";

export interface WakeDecision {
  readonly agentId: AgentId;
  readonly wakeNonce: string;
  readonly triggers: readonly WakeTriggerKind[];
  readonly reservedTokens: number;
}

export interface AgentSensorReading {
  readonly h3Index: H3Index;
  readonly coordinates: string;
  readonly elevationM: number;
  readonly biome: string;
  readonly soilPh: number;
  readonly irradianceWm2: number;
  readonly particulatesUgm3: number;
  readonly floraCoverGm2: number;
  readonly windVector: string;
  readonly fordableRuin: boolean;
  readonly isWater: boolean;
  readonly fordFlooded: boolean;
}

export interface AgentTelemetryView {
  readonly agentId: AgentId;
  readonly callsign: string;
  readonly serialNumber: string;
  readonly operatorTag: string;
  readonly epochMin: number;
  readonly lifecycleState: string;
  readonly location: AgentSensorReading;
  readonly batteryPct: number;
  readonly batteryKwh: number;
  readonly hullPct: number;
  readonly massKg: number;
  readonly cargoPct: number;
  readonly nvramLog: string;
  readonly contactsLedgerText: string;
  readonly untrustedRfBlocks: readonly string[];
  readonly untrustedDirectiveBlocks: readonly string[];
  readonly eventLog: readonly string[];
}

export interface SpectatorRfEntry {
  readonly packetId: string;
  readonly fromCallsign: string;
  readonly scope: "local" | "regional" | "node" | "orbital_beacon";
  readonly channelDisplay: string;
  readonly message: string;
  readonly epochMin: number;
}

export interface SpectatorDiff {
  readonly sectorId: string;
  readonly subtickCount: number;
  readonly epochMin: number;
  readonly exploredHexCount: number;
  readonly greenHexCount: number;
  readonly dirtyCells: readonly H3Index[];
  readonly dirtyAgents: readonly AgentId[];
  readonly dirtyStructures: readonly StructureId[];
  readonly rfTransmissions: readonly SpectatorRfEntry[];
  readonly highlights: readonly ScoredHighlight[];
}

export interface StateStorePort {
  loadState(): WorldState | null;
  flushDirty(state: WorldState): void;
}

export interface TerrainPort {
  resolveHex(h3Index: H3Index): HexCell | null;
}

export interface WakeBusPort {
  dispatchWake(decision: WakeDecision, telemetry: AgentTelemetryView): void;
}

export interface BroadcastPort {
  broadcastSpectatorDiff(diff: SpectatorDiff): void;
  publishHighlights(highlights: readonly ScoredHighlight[]): void;
}

export interface KernelPorts {
  readonly stateStore?: StateStorePort;
  readonly terrain?: TerrainPort;
  readonly wakeBus?: WakeBusPort;
  readonly broadcast?: BroadcastPort;
}

export interface StepResult {
  readonly state: WorldState;
  readonly events: readonly DomainEvent[];
  readonly wakes: readonly WakeDecision[];
  readonly commandResults: readonly CommandExecutionResult[];
}
