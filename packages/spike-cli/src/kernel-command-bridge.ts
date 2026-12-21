import {
  ALL_MATERIALS,
  type AgentUnit,
  type CatalogueData,
  type DirectiveAckStatus,
  type EngageVerb,
  type MaterialId,
  type StandingOrderRule,
  type ToolCallInput,
  type WeatherEventKind,
  type WorldState,
} from "@revirra/kernel";
import { isRecord, readBoolean, readNumber, readString } from "./guards.ts";
import type { ToolCallRequest } from "./types.ts";

function findMaterial(raw: string | undefined): MaterialId | undefined {
  if (raw === undefined) return undefined;
  return ALL_MATERIALS.find((m) => m === raw);
}

function findAckStatus(raw: string | undefined): DirectiveAckStatus {
  if (raw === "DEFER" || raw === "MODIFY" || raw === "DECLINE") return raw;
  return "ACCEPT";
}

function findEngageVerb(raw: string | undefined): EngageVerb {
  if (raw === "occupy" || raw === "lock" || raw === "jam" || raw === "sabotage") return raw;
  return "salvage";
}

function parseStandingRule(args: Readonly<Record<string, unknown>>): StandingOrderRule {
  const id = readString(args, "rule_id") ?? "r1";
  const condStr = (readString(args, "condition") ?? "battery_pct < 20").toLowerCase();
  const actionStr = (readString(args, "action") ?? "standby(sealed)").toLowerCase();
  const numMatch = /(\d+)/.exec(condStr);
  const threshold = numMatch?.[1] !== undefined ? Number(numMatch[1]) : 20;
  let condition: StandingOrderRule["condition"] = "battery_below";
  let weatherKind: WeatherEventKind | undefined;
  if (condStr.includes("weather") || condStr.includes("acid_dust_front")) {
    condition = "weather_is";
    weatherKind = "acid_dust_front";
  } else if (condStr.includes("cargo")) {
    condition = "cargo_pct_gte";
  } else if (condStr.includes("uplink")) {
    condition = "uplink_lost";
  }
  const actions: StandingOrderRule["actions"] = actionStr.includes("recharge")
    ? [{ tool: "service", target: "self", action: "recharge" }]
    : [{ tool: "standby", mode: actionStr.includes("normal") ? "normal" : "sealed" }];
  return { id, condition, threshold, weatherKind, actions };
}

function parseSettings(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    }
  }
  return out;
}

function translateMetaOrSensorCall(call: ToolCallRequest): ToolCallInput | null {
  const a = call.arguments;
  if (call.name === "nvram_log") {
    return {
      tool: "nvram_log",
      mode: readString(a, "mode") === "replace" ? "replace" : "append",
      content: readString(a, "content") ?? "",
    };
  }
  if (call.name === "standing_order") {
    const rawOp = readString(a, "op");
    const op = rawOp === "remove" || rawOp === "clear" ? rawOp : "set";
    return {
      tool: "standing_order",
      op,
      rule: op === "set" ? parseStandingRule(a) : undefined,
      ruleId: readString(a, "rule_id"),
    };
  }
  if (call.name === "ack_directive") {
    return {
      tool: "ack_directive",
      directiveId: readString(a, "directive_id") ?? "",
      status: findAckStatus(readString(a, "status")),
      reason: readString(a, "reason") ?? "",
    };
  }
  if (call.name === "abort") {
    return { tool: "abort", taskId: readString(a, "task_id") };
  }
  if (call.name === "configure") {
    return {
      tool: "configure",
      structureId: readString(a, "structure_id") ?? readString(a, "structure") ?? "",
      settings: parseSettings(a["settings"]),
    };
  }
  return null;
}

function translateClass1Call(
  call: ToolCallRequest,
  unit: AgentUnit,
): ToolCallInput | null {
  const a = call.arguments;
  if (call.name === "transmit") {
    return {
      tool: "transmit",
      message: readString(a, "message") ?? "",
      scope: readString(a, "scope") === "local" ? "local" : "regional",
      channel: readString(a, "channel"),
    };
  }
  if (call.name === "listen") {
    return { tool: "listen", channel: readString(a, "channel") ?? "scan" };
  }
  if (call.name === "survey") {
    return { tool: "survey", radius: readNumber(a, "radius") };
  }
  if (call.name === "inspect") {
    const raw = readString(a, "target") ?? unit.h3Index;
    const targetId = raw.startsWith("poi-bio-vault") ? "bio_vault" : raw.startsWith("poi-") ? unit.h3Index : raw;
    return { tool: "inspect", targetId };
  }
  return null;
}

function translatePhysicalCall(
  call: ToolCallRequest,
  state: WorldState,
  unit: AgentUnit,
): ToolCallInput | null {
  const a = call.arguments;
  if (call.name === "navigate") {
    return { tool: "navigate", targetH3: readString(a, "target_h3") ?? unit.h3Index };
  }
  if (call.name === "extract") {
    const rawMat = readString(a, "material");
    const material = rawMat === "biomass" ? "biomass" : (findMaterial(rawMat) ?? "scrap_steel");
    return {
      tool: "extract",
      material,
      targetKg: readNumber(a, "target_kg") ?? 20,
      mode: readString(a, "mode") === "strip" ? "strip" : "selective",
    };
  }
  if (call.name === "scavenge") {
    return { tool: "scavenge", ruinId: readString(a, "ruin") };
  }
  if (call.name === "cargo") {
    const rawOp = readString(a, "op");
    const op =
      rawOp === "pickup" || rawOp === "deposit" || rawOp === "withdraw" ? rawOp : "drop";
    const rawItem = readString(a, "item");
    const item = rawItem === "all" ? "all" : (findMaterial(rawItem) ?? "scrap_steel");
    return { tool: "cargo", op, item, qty: readNumber(a, "qty"), targetId: readString(a, "target") };
  }
  if (call.name === "build") {
    return {
      tool: "build",
      template: readString(a, "template") ?? "",
      params: parseSettings(a["params"]),
      siteH3: readString(a, "site"),
    };
  }
  return translateSocialOrServiceCall(call, state, unit);
}

function translateSocialOrServiceCall(
  call: ToolCallRequest,
  state: WorldState,
  unit: AgentUnit,
): ToolCallInput | null {
  const a = call.arguments;
  if (call.name === "dismantle") {
    return { tool: "dismantle", structureId: readString(a, "structure_id") ?? "" };
  }
  if (call.name === "service") {
    const rawAct = readString(a, "action");
    const action = rawAct === "repair" || rawAct === "retrofit" ? rawAct : "recharge";
    return { tool: "service", targetId: readString(a, "target") ?? "self", action };
  }
  if (call.name === "give") {
    const ref = readString(a, "target") ?? "";
    const peer = Object.values(state.agents).find((u) => u.agentId === ref || u.callsign === ref);
    return {
      tool: "give",
      targetAgentId: peer?.agentId ?? ref,
      item: findMaterial(readString(a, "item")) ?? "scrap_steel",
      qty: readNumber(a, "qty") ?? 1,
    };
  }
  if (call.name === "standby") {
    const mode = readString(a, "mode") === "sealed" ? "sealed" : "normal";
    return { tool: "standby", mode, durationMin: readNumber(a, "duration_min") };
  }
  return call.name === "engage" ? translateEngageCall(a, unit) : null;
}

function translateEngageCall(
  a: Readonly<Record<string, unknown>>,
  unit: AgentUnit,
): ToolCallInput {
  const verb = findEngageVerb(readString(a, "verb"));
  const raw = readString(a, "target") ?? unit.h3Index;
  const targetId =
    raw.includes("bio-vault") || raw.includes("cryo") ? "vault_cryo_core" : raw;
  return {
    tool: "engage",
    verb,
    targetId,
    confirmIrreversible: readBoolean(a, "confirm_irreversible") ?? false,
  };
}

export function translateSpikeToolCalls(
  calls: readonly ToolCallRequest[],
  state: WorldState,
  unit: AgentUnit,
): { mapped: ToolCallInput[]; unmapped: ToolCallRequest[] } {
  const mapped: ToolCallInput[] = [];
  const unmapped: ToolCallRequest[] = [];
  for (const call of calls) {
    const converted =
      translateMetaOrSensorCall(call) ??
      translateClass1Call(call, unit) ??
      translatePhysicalCall(call, state, unit);
    if (converted !== null) {
      mapped.push(converted);
    } else {
      unmapped.push(call);
    }
  }
  return { mapped, unmapped };
}

/** Ensures co-located staging of local cell mineral deposits for spike builds/gives when needed. */
export function prepareMultiHopPath(
  state: WorldState,
  startH3: string,
  goalH3: string,
): string[] {
  if (startH3 === goalH3) return [];
  const visited = new Set<string>([startH3]);
  const parent: Record<string, string> = {};
  const queue: string[] = [startH3];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined) break;
    if (cur === goalH3) break;
    const cell = state.cells[cur];
    if (cell === undefined) continue;
    for (const nb of cell.neighbors) {
      const nbCell = state.cells[nb];
      if (nbCell === undefined || visited.has(nb)) continue;
      if (nbCell.isWater && !nbCell.fordableRuin) continue;
      visited.add(nb);
      parent[nb] = cur;
      queue.push(nb);
    }
  }
  if (!visited.has(goalH3)) return [];
  const path: string[] = [];
  let node: string | undefined = goalH3;
  while (node !== undefined && node !== startH3) {
    path.unshift(node);
    node = parent[node];
  }
  return path;
}

export function computeBuildDeficit(
  state: WorldState,
  unit: AgentUnit,
  template: string,
  catalogue: CatalogueData,
): Partial<Record<MaterialId, number>> {
  const design = catalogue.designs[template];
  const cell = state.cells[unit.h3Index];
  const staged: Partial<Record<MaterialId, number>> = {};
  if (design === undefined || cell === undefined) return staged;
  for (const mat of ALL_MATERIALS) {
    const need = design.bom[mat] ?? 0;
    const have = (unit.inventory[mat] ?? 0) + (cell.groundItems[mat] ?? 0);
    if (need > have && (cell.resources[mat] ?? 0) >= need - have) {
      staged[mat] = need - have;
    }
  }
  return staged;
}
