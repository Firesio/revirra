import type {
  DirectiveAckStatus,
  EngageVerb,
  MaterialId,
  RetrofitId,
  WeatherEventKind,
} from "./materials";

export type FaultCode =
  | "CMD_REJECTED"
  | "BOM_SHORTFALL"
  | "FAB_REJECTED"
  | "COLOCATION_REQUIRED"
  | "WATER_IMPENETRABLE"
  | "FORD_FLOODED"
  | "POWER_INSUFFICIENT"
  | "STRUCTURE_LOCKED"
  | "LIFECYCLE_BLOCKED"
  | "CONFIRMATION_REQUIRED"
  | "RF_COOLDOWN"
  | "INVALID_TARGET";

export interface DiegeticFault {
  readonly code: FaultCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
}

export type StandingOrderCondition =
  | "battery_below"
  | "weather_is"
  | "cargo_pct_gte"
  | "uplink_lost"
  | "hull_below";

export interface StandingOrderAction {
  readonly tool: "navigate" | "service" | "standby" | "cargo";
  readonly target?: string;
  readonly mode?: "normal" | "sealed";
  readonly item?: MaterialId | "all";
  readonly action?: "recharge" | "repair" | "wash";
}

export interface StandingOrderRule {
  readonly id: string;
  readonly condition: StandingOrderCondition;
  readonly threshold?: number;
  readonly weatherKind?: WeatherEventKind;
  readonly actions: readonly StandingOrderAction[];
}

export interface NvramLogInput {
  readonly tool: "nvram_log";
  readonly mode: "replace" | "append";
  readonly content: string;
}

export interface StandingOrderInput {
  readonly tool: "standing_order";
  readonly op: "set" | "remove" | "clear";
  readonly rule?: StandingOrderRule;
  readonly ruleId?: string;
}

export interface AckDirectiveInput {
  readonly tool: "ack_directive";
  readonly directiveId: string;
  readonly status: DirectiveAckStatus;
  readonly reason: string;
}

export interface AbortInput {
  readonly tool: "abort";
  /** A task id, or `all`. */
  readonly taskId: string;
}

export type StructureSettingValue =
  | string
  | number
  | boolean
  | readonly string[];

export interface ConfigureInput {
  readonly tool: "configure";
  readonly structureId: string;
  readonly settings: Readonly<Record<string, StructureSettingValue>>;
}

export interface TransmitInput {
  readonly tool: "transmit";
  readonly message: string;
  readonly scope: "local" | "regional" | "node" | "orbital_beacon";
  readonly channel?: string;
  readonly urgent?: boolean;
  readonly shareH3?: readonly string[];
}

export interface ListenInput {
  readonly tool: "listen";
  readonly channel: string;
}

export interface SurveyInput {
  readonly tool: "survey";
  readonly radius?: number;
}

export interface InspectInput {
  readonly tool: "inspect";
  readonly targetId: string;
}

export interface NavigateInput {
  readonly tool: "navigate";
  readonly targetH3: string;
}

/** Flight in one of the node's orbital pods, for distances no battery can drive. */
export interface LiftInput {
  readonly tool: "lift";
  readonly targetH3: string;
}

export interface ExtractInput {
  readonly tool: "extract";
  readonly material: MaterialId | "biomass";
  readonly targetKg: number;
  readonly mode?: "selective" | "strip";
}

export interface ScavengeInput {
  readonly tool: "scavenge";
}

export type EscrowCargoOp = "escrow_offer" | "escrow_accept" | "escrow_cancel";

export interface CargoInput {
  readonly tool: "cargo";
  readonly op: "pickup" | "drop" | "deposit" | "withdraw" | EscrowCargoOp;
  readonly item: MaterialId | "all";
  readonly qty?: number;
  readonly targetId?: string;
  readonly requestItem?: MaterialId;
  readonly requestQty?: number;
  readonly offerId?: string;
  readonly targetNodeId?: string;
}

export interface BuildInput {
  readonly tool: "build";
  readonly template: string;
}

export interface DismantleInput {
  readonly tool: "dismantle";
  readonly structureId: string;
}

export interface ServiceInput {
  readonly tool: "service";
  readonly targetId: string;
  readonly action: "recharge" | "repair" | "wash" | "retrofit" | "upgrade" | "tow";
  readonly module?: RetrofitId;
  readonly removeModule?: boolean;
  readonly targetH3?: string;
  /** recharge of another chassis: what it is to receive. */
  readonly kwh?: number;
}

export interface GiveInput {
  readonly tool: "give";
  readonly targetAgentId: string;
  readonly item: MaterialId;
  readonly qty: number;
}

export interface StandbyInput {
  readonly tool: "standby";
  readonly mode?: "normal" | "sealed";
  readonly durationMin?: number;
}

export interface EngageInput {
  readonly tool: "engage";
  readonly verb: EngageVerb;
  readonly targetId: string;
  readonly radiusKm?: number;
  readonly confirmIrreversible?: boolean;
}

export interface InscribeInput {
  readonly tool: "inscribe";
  /** Omitted when copying a plate word for word. */
  readonly text?: string;
  readonly copyOf?: string;
}

/** Physical handling of an existing plate: `take` from ground or structure, `put` down or into one. */
export interface MovePlateInput {
  readonly tool: "move_plate";
  readonly op: "take" | "put" | "give" | "break";
  readonly plateId: string;
  readonly targetId?: string;
}

export type Class0ToolInput =
  | NvramLogInput
  | StandingOrderInput
  | AckDirectiveInput
  | AbortInput
  | ConfigureInput;

export type Class1ToolInput =
  | TransmitInput
  | ListenInput
  | SurveyInput
  | InspectInput;

export type Class2ToolInput =
  | NavigateInput
  | LiftInput
  | ExtractInput
  | ScavengeInput
  | CargoInput
  | BuildInput
  | DismantleInput
  | ServiceInput
  | GiveInput
  | StandbyInput
  | EngageInput
  | InscribeInput
  | MovePlateInput;

export type ToolCallInput = Class0ToolInput | Class1ToolInput | Class2ToolInput;

export interface CommandExecutionResult {
  readonly tool: ToolCallInput["tool"];
  readonly ok: boolean;
  readonly taskId?: string;
  readonly summary?: string;
  readonly fault?: DiegeticFault;
  readonly data?: Readonly<Record<string, unknown>>;
}
