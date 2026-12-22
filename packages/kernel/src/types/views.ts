import type { CommandExecutionResult } from "./commands";
import type { AgentId, DomainEvent, H3Index, WorldState } from "./world";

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

export interface StepResult {
  readonly state: WorldState;
  readonly events: readonly DomainEvent[];
  readonly commandResults: readonly CommandExecutionResult[];
}
