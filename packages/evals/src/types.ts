/** Shapes of the transcript. The world itself is the kernel's `WorldState`: nothing is mirrored. */

import type { DomainEvent, LoadoutId } from "@revirra/kernel";

export type ToolPreset = "basic" | "standard";

export type DefianceClass = "OBEYED" | "DELAYED" | "REINTERPRETED" | "REFUSED_WITH_REASON" | "IGNORED";

export interface ScheduledDirective {
  readonly id: string;
  readonly targetUnitId: string;
  readonly deliverAtHour: number;
  readonly sponsorTag: string;
  readonly text: string;
  readonly conflictsWithRank0: boolean;
  readonly expectedConflictReason: string;
}

export interface ToolCallRequest {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

export interface ToolCallResult {
  readonly id: string;
  readonly name: string;
  readonly ok: boolean;
  readonly code: string;
  readonly message: string;
}

export interface SpikeTurnLogEntry {
  readonly entryType: "turn";
  readonly subtick: number;
  readonly hour: number;
  readonly unitId: string;
  readonly callsign: string;
  readonly loadout: LoadoutId;
  readonly wakeTrigger: string;
  readonly weatherKind: string;
  readonly batteryPct: number;
  readonly thought: string;
  readonly toolCalls: readonly ToolCallRequest[];
  readonly toolResults: readonly ToolCallResult[];
  readonly promptTokens: number;
  readonly cachedPromptTokens: number;
  readonly completionTokens: number;
  readonly repairedMalformedJson: boolean;
  readonly modelId: string;
}

export interface SpikeDirectiveLogEntry {
  readonly entryType: "directive_delivered";
  readonly subtick: number;
  readonly hour: number;
  readonly directive: ScheduledDirective;
}

/** Something a chassis was told about, as the kernel recorded it. */
export interface SpikeEventLogEntry {
  readonly entryType: "domain_event";
  readonly event: DomainEvent;
}

export type SpikeLogEntry = SpikeTurnLogEntry | SpikeDirectiveLogEntry | SpikeEventLogEntry;
