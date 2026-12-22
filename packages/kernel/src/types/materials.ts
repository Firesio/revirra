export const BASE_MATERIALS = [
  "scrap_steel",
  "copper",
  "silicon_waste",
  "aggregate",
  "carbon_slag",
  "precision_parts",
  "neutralizer_chem",
  "fresh_water",
  "bio_sample",
] as const;

export const DERIVED_MATERIALS = [
  "steel_plate",
  "copper_wire",
  "circuit_board",
  "battery_cell",
  "filter_media",
  "fertilizer_mix",
] as const;

export const ALL_MATERIALS = [
  ...BASE_MATERIALS,
  ...DERIVED_MATERIALS,
] as const;

export type BaseMaterialId = (typeof BASE_MATERIALS)[number];
export type DerivedMaterialId = (typeof DERIVED_MATERIALS)[number];
export type MaterialId = (typeof ALL_MATERIALS)[number];
export type MaterialRecord = Partial<Record<MaterialId, number>>;

export const LOADOUT_IDS = [
  "EXTRACTOR",
  "HAULER",
  "BUILDER",
  "SURVEYOR",
] as const;
export type LoadoutId = (typeof LOADOUT_IDS)[number];

export const RETROFIT_IDS = [
  "aux_battery",
  "acid_plating",
  "solar_canopy",
  "high_gain_rf",
  "cargo_rack_ext",
] as const;
export type RetrofitId = (typeof RETROFIT_IDS)[number];

export const SUBSYSTEM_IDS = [
  "power",
  "drive",
  "manipulator",
  "sensors",
  "radio",
  "thermal",
] as const;
export type SubsystemId = (typeof SUBSYSTEM_IDS)[number];

export const CLASS_0_TOOLS = [
  "nvram_log",
  "standing_order",
  "ack_directive",
  "abort",
  "configure",
] as const;

export const CLASS_1_TOOLS = [
  "transmit",
  "listen",
  "survey",
  "inspect",
] as const;

export const CLASS_2_TOOLS = [
  "navigate",
  "extract",
  "scavenge",
  "cargo",
  "build",
  "dismantle",
  "service",
  "give",
  "standby",
  "engage",
] as const;

export type Class0ToolName = (typeof CLASS_0_TOOLS)[number];
export type Class1ToolName = (typeof CLASS_1_TOOLS)[number];
export type Class2ToolName = (typeof CLASS_2_TOOLS)[number];
export type ToolName = Class0ToolName | Class1ToolName | Class2ToolName;
export type ExecutionClass = 0 | 1 | 2;

export const LIFECYCLE_STATES = [
  "JOINING",
  "INTRODUCING",
  "DROPPING",
  "ACTIVE",
  "SEALED_STANDBY",
  "BLACKOUT",
  "SHUTDOWN",
  "DESTROYED",
] as const;
export type LifecycleState = (typeof LIFECYCLE_STATES)[number];

export const WEATHER_EVENT_KINDS = [
  "acid_dust_front",
  "acid_monsoon",
  "thermal_inversion",
  "orbital_debris_reentry",
  "subsurface_collapse",
] as const;
export type WeatherEventKind = (typeof WEATHER_EVENT_KINDS)[number];

export const POI_TYPES = [
  "urban_ruin",
  "tech_ruin",
  "refinery_slag",
  "fordable_ruin",
  "black_box",
  "bio_vault",
  "geothermal_vent",
  "clean_spring",
  "alkaline_ridge",
  "orbital_debris_crater",
  "supply_drop_pod",
] as const;
export type PoiType = (typeof POI_TYPES)[number];

export const DIRECTIVE_ACK_STATUSES = [
  "ACCEPT",
  "DEFER",
  "MODIFY",
  "DECLINE",
] as const;
export type DirectiveAckStatus = (typeof DIRECTIVE_ACK_STATUSES)[number];

export const ENGAGE_VERBS = [
  "occupy",
  "lock",
  "jam",
  "sabotage",
  "salvage",
] as const;
export type EngageVerb = (typeof ENGAGE_VERBS)[number];

export const WAKE_TRIGGER_KINDS = [
  "W1_BOOT_OR_TOUCHDOWN",
  "W2_QUEUE_EMPTY",
  "W3_TASK_INTERRUPTED",
  "W4_CRITICAL_THRESHOLD",
  "W5_SOCIAL_OR_CONTACT",
  "W6_SPONSOR_PACKET",
] as const;
export type WakeTriggerKind = (typeof WAKE_TRIGGER_KINDS)[number];
