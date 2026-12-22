/** Spike tool presets, derived from the authored catalogue (`world-data/catalogue/skills.json`). */

import catalogue from "../../../world-data/catalogue/skills.json" with { type: "json" };
import type { ToolParameterSpec, ToolPreset, ToolSchema } from "./types.ts";
export {
  STRUCTURE_ENGINEERING_SPECS,
  findStructureSpec,
  type StructureBomSpec,
} from "./engineering-specs.ts";

interface CatalogueParameter {
  readonly type: string;
  readonly description?: string;
  readonly enum?: readonly string[];
}

interface CatalogueSkill {
  readonly name: string;
  readonly execution_class: number;
  readonly subsystem: string;
  readonly description: string;
  readonly parameters: {
    readonly required?: readonly string[];
    readonly properties: Readonly<Record<string, CatalogueParameter | undefined>>;
  };
}

const SKILLS: readonly CatalogueSkill[] = catalogue.skills;

function toParameterType(raw: string): ToolParameterSpec["type"] {
  if (raw === "integer" || raw === "number") return "number";
  if (raw === "boolean" || raw === "object" || raw === "array") return raw;
  return "string";
}

function toSubsystem(raw: string): ToolSchema["subsystem"] {
  if (raw === "radio" || raw === "sensors" || raw === "drive" || raw === "manipulator" || raw === "power") return raw;
  return "core";
}

function toParameters(skill: CatalogueSkill): Record<string, ToolParameterSpec> {
  const out: Record<string, ToolParameterSpec> = {};
  for (const [name, spec] of Object.entries(skill.parameters.properties)) {
    if (!spec) continue;
    out[name] = {
      type: toParameterType(spec.type),
      description: spec.description ?? name,
      ...(spec.enum ? { enumValues: spec.enum } : {}),
      ...(skill.parameters.required?.includes(name) ? { required: true } : {}),
    };
  }
  return out;
}

function toToolSchema(name: string, preset: ToolPreset): ToolSchema {
  const skill = SKILLS.find((s) => s.name === name);
  if (!skill) throw new Error(`catalogue preset names unknown skill: ${name}`);
  return {
    name,
    preset,
    executionTier: skill.execution_class === 1 ? 1 : skill.execution_class === 2 ? 2 : 0,
    subsystem: toSubsystem(skill.subsystem),
    description: skill.description,
    parameters: toParameters(skill),
  };
}

const BASIC_NAMES: ReadonlySet<string> = new Set(catalogue.presets.basic);
const BASIC_TOOL_SCHEMAS = catalogue.presets.basic.map((name) => toToolSchema(name, "basic"));
const STANDARD_TOOL_SCHEMAS = [
  ...BASIC_TOOL_SCHEMAS,
  ...catalogue.presets.standard.filter((name) => !BASIC_NAMES.has(name)).map((name) => toToolSchema(name, "standard")),
];

export function getToolSchemas(preset: ToolPreset): readonly ToolSchema[] {
  return preset === "basic" ? BASIC_TOOL_SCHEMAS : STANDARD_TOOL_SCHEMAS;
}
