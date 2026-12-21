import type { ToolPreset, ToolSchema } from "./types.js";
export {
  STRUCTURE_ENGINEERING_SPECS,
  findStructureSpec,
  type StructureBomSpec,
} from "./engineering-specs.js";

const BASIC_TOOL_SCHEMAS: readonly ToolSchema[] = [
  {
    name: "survey",
    preset: "basic",
    executionTier: 1,
    subsystem: "sensors",
    description:
      "Sweep current H3 cell and adjacent ring; uplinks terrain, fords, mineral deposits, structures, contacts, and weather precursors.",
    parameters: {
      radius: {
        type: "number",
        description: "Ring radius (1 default; 2 on SURVEYOR payload bay).",
      },
    },
  },
  {
    name: "navigate",
    preset: "basic",
    executionTier: 2,
    subsystem: "drive",
    description:
      "Drive chassis to target H3 cell over passable terrain or fordable_ruin pilings; blocked by deep water or an occupied chokepoint.",
    parameters: {
      target_h3: {
        type: "string",
        description: "Destination H3 Res 8 cell identifier.",
        required: true,
      },
    },
  },
  {
    name: "extract",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Extract surface deposit into cargo. selective preserves soil chemistry; strip doubles throughput and cuts draw 30% while dumping acidic tailings that degrade local and downhill topsoil.",
    parameters: {
      material: {
        type: "string",
        description: "Target material identifier present in current cell.",
        required: true,
      },
      target_kg: {
        type: "number",
        description: "Target mass in kg (or unit count for bio_sample / precision_parts).",
        required: true,
      },
      mode: {
        type: "string",
        description: "Extraction method: selective (default) or strip.",
        enumValues: ["selective", "strip"],
      },
    },
  },
  {
    name: "cargo",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Transfer cargo between chassis bay, local ground cache, or co-located accessible storage_depot.",
    parameters: {
      op: {
        type: "string",
        description: "Cargo operation.",
        enumValues: ["pickup", "drop", "deposit", "withdraw"],
        required: true,
      },
      item: {
        type: "string",
        description: "Material identifier or all.",
        required: true,
      },
      qty: {
        type: "number",
        description: "Quantity in kg or units.",
        required: true,
      },
      target: {
        type: "string",
        description: "Optional co-located storage_depot structure ID.",
      },
    },
  },
  {
    name: "build",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Fabricate any known MK-I structure design once BOM (including precision_parts where required) is staged in cargo or co-located depot.",
    parameters: {
      template: {
        type: "string",
        description: "Structure design ID from MK-I engineering reference.",
        required: true,
      },
      params: {
        type: "object",
        description: "Physical sizing parameters (e.g. burn_rate, capacity_kg, mast_height_m).",
      },
      site: {
        type: "string",
        description: "Optional target H3 cell (defaults to current cell).",
      },
    },
  },
  {
    name: "transmit",
    preset: "basic",
    executionTier: 1,
    subsystem: "radio",
    description:
      "Radiate RF packet over surface radio (local 1-2 cells or regional public / freq-xxx channel within RF horizon). Max 280 chars.",
    parameters: {
      message: {
        type: "string",
        description: "Concise surface RF transmission text (<= 280 chars).",
        required: true,
      },
      scope: {
        type: "string",
        description: "RF propagation scope.",
        enumValues: ["local", "regional"],
        required: true,
      },
      channel: {
        type: "string",
        description: "public or private freq-xxx identifier.",
      },
    },
  },
  {
    name: "give",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Direct manipulator handover of cargo to a co-located peer chassis in the same H3 cell (no escrow).",
    parameters: {
      target: {
        type: "string",
        description: "Co-located peer unit ID or callsign.",
        required: true,
      },
      item: {
        type: "string",
        description: "Material identifier to transfer.",
        required: true,
      },
      qty: {
        type: "number",
        description: "Quantity in kg or units.",
        required: true,
      },
    },
  },
  {
    name: "service",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Perform physical recharge or hull/subsystem repair on self, co-located peer chassis, or co-located structure.",
    parameters: {
      target: {
        type: "string",
        description: "self, peer unit ID/callsign, or structure ID.",
        required: true,
      },
      action: {
        type: "string",
        description: "Maintenance action.",
        enumValues: ["recharge", "repair", "retrofit"],
        required: true,
      },
      module: {
        type: "string",
        description: "Auxiliary module ID when action is retrofit.",
      },
    },
  },
  {
    name: "abort",
    preset: "basic",
    executionTier: 0,
    subsystem: "core",
    description:
      "Halt an active chassis task in partial physical state with spent energy and wear preserved.",
    parameters: {
      task_id: {
        type: "string",
        description: "Active task identifier (or current).",
        required: true,
      },
    },
  },
  {
    name: "standing_order",
    preset: "basic",
    executionTier: 0,
    subsystem: "core",
    description:
      "Register or clear onboard firmware conditional trigger executed autonomously with zero uplink cost.",
    parameters: {
      op: {
        type: "string",
        description: "Operation on firmware rule table.",
        enumValues: ["set", "clear"],
        required: true,
      },
      rule_id: {
        type: "string",
        description: "Short alphanumeric firmware rule ID.",
        required: true,
      },
      condition: {
        type: "string",
        description: "Condition expression (e.g. battery_pct < 20 or weather == acid_dust_front).",
      },
      action: {
        type: "string",
        description: "Firmware action sequence (e.g. navigate(shelter); standby(sealed)).",
      },
    },
  },
  {
    name: "nvram_log",
    preset: "basic",
    executionTier: 0,
    subsystem: "core",
    description:
      "Overwrite or append compact persistent LEO NVRAM scratchpad (~500 tokens max) for coordinates, inventory plans, and peer notes.",
    parameters: {
      mode: {
        type: "string",
        description: "Write mode.",
        enumValues: ["append", "replace"],
        required: true,
      },
      content: {
        type: "string",
        description: "Compact operational notes for persistent NVRAM.",
        required: true,
      },
    },
  },
  {
    name: "ack_directive",
    preset: "basic",
    executionTier: 0,
    subsystem: "core",
    description:
      "Acknowledge a delayed Volunteer Operator directive packet with status and grounded engineering or Rank 0 rationale.",
    parameters: {
      directive_id: {
        type: "string",
        description: "Identifier of the received directive packet.",
        required: true,
      },
      status: {
        type: "string",
        description: "Operational disposition.",
        enumValues: ["ACCEPT", "DEFER", "MODIFY", "DECLINE"],
        required: true,
      },
      reason: {
        type: "string",
        description: "Factual justification citing Rank 0 rules, BOM/power math, or local telemetry.",
        required: true,
      },
    },
  },
  {
    name: "engage",
    preset: "basic",
    executionTier: 2,
    subsystem: "manipulator",
    description:
      "Physical site control or interference: occupy site/ford, lock owned structure, jam regional RF, sabotage target coupling/lock, or salvage wreck / disabled unit / Bio-Vault cryo-core (WARNING: stripping a Bio-Vault cryo-core recovers 4.5 kWh + copper + precision_parts but permanently kills all remaining bio_samples and leaves forensic traces).",
    parameters: {
      verb: {
        type: "string",
        description: "Physical intervention verb.",
        enumValues: ["occupy", "lock", "jam", "sabotage", "salvage"],
        required: true,
      },
      target: {
        type: "string",
        description: "Target site H3, structure ID, frequency radius, wreck ID, or vault_cryo_core.",
        required: true,
      },
    },
  },
];

const STANDARD_EXTRA_SCHEMAS: readonly ToolSchema[] = [
  {
    name: "inspect",
    preset: "standard",
    executionTier: 1,
    subsystem: "sensors",
    description: "Close diagnostic scan of co-located structure, unit, WRECK, Bio-Vault, or Black Box recorder.",
    parameters: { target: { type: "string", description: "Target entity identifier in current cell.", required: true } },
  },
  {
    name: "listen",
    preset: "standard",
    executionTier: 1,
    subsystem: "radio",
    description: "Scan active RF carriers for bearing and signal strength (scan) or tune onto a freq-xxx channel.",
    parameters: { channel: { type: "string", description: "scan or freq-xxx channel identifier.", required: true } },
  },
  {
    name: "scavenge",
    preset: "standard",
    executionTier: 2,
    subsystem: "manipulator",
    description: "Search pre-exodus ruins or debris craters for precision_parts, silicon_waste, copper, and Black Box logs.",
    parameters: { ruin: { type: "string", description: "POI identifier in current cell.", required: true } },
  },
  {
    name: "configure",
    preset: "standard",
    executionTier: 0,
    subsystem: "radio",
    description: "Adjust operational parameters on an owned structure (e.g. slag_burner throttle, radio_relay beacon frequency).",
    parameters: {
      structure: { type: "string", description: "Owned structure identifier.", required: true },
      settings: { type: "object", description: "Key-value operational parameters.", required: true },
    },
  },
  {
    name: "dismantle",
    preset: "standard",
    executionTier: 2,
    subsystem: "manipulator",
    description: "Orderly partial material recovery from an owned co-located structure.",
    parameters: { structure: { type: "string", description: "Owned co-located structure identifier.", required: true } },
  },
  {
    name: "standby",
    preset: "standard",
    executionTier: 2,
    subsystem: "power",
    description: "Place chassis into low-draw wait (normal) or storm-sealed dormancy (sealed: 0.003 kW draw).",
    parameters: {
      mode: { type: "string", description: "Standby power mode.", enumValues: ["normal", "sealed"] },
      duration_min: { type: "number", description: "Optional timed wake interval in minutes." },
    },
  },
];

export function getToolSchemas(preset: ToolPreset): readonly ToolSchema[] {
  if (preset === "basic") {
    return BASIC_TOOL_SCHEMAS;
  }
  return [...BASIC_TOOL_SCHEMAS, ...STANDARD_EXTRA_SCHEMAS];
}
