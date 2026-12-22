/**
 * Full 19-tool MCP -> `@revirra/kernel` command bridge covering every hardware tool
 * in `world-data/catalogue/skills.json` with parameter alias normalization.
 */

import {
  ALL_MATERIALS,
  RETROFIT_IDS,
  type AgentUnit,
  type DirectiveAckStatus,
  type EngageVerb,
  type MaterialId,
  type RetrofitId,
  type StandingOrderAction,
  type StandingOrderRule,
  type StructureSettingValue,
  type ToolCallInput,
  type WeatherEventKind,
  type WorldState,
} from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { isRecord, readNumber, readString, readStringArray } from "../util.ts";

function stripH3Prefix(raw: string | undefined): string | undefined {
  return raw ? raw.replace(/^h3:/i, "").trim() : undefined;
}

function findMaterial(raw: string | undefined): MaterialId | undefined {
  if (!raw) {
    return undefined;
  }
  return ALL_MATERIALS.find((m) => m === raw);
}

function findRetrofit(raw: string | undefined): RetrofitId | undefined {
  if (!raw) {
    return undefined;
  }
  return RETROFIT_IDS.find((r) => r === raw);
}

function findAckStatus(raw: string | undefined): DirectiveAckStatus {
  if (raw === "DEFER" || raw === "MODIFY" || raw === "DECLINE") {
    return raw;
  }
  return "ACCEPT";
}

function findEngageVerb(raw: string | undefined): EngageVerb {
  if (raw === "occupy" || raw === "lock" || raw === "jam" || raw === "sabotage") {
    return raw;
  }
  return "salvage";
}

function parseBuildParams(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!isRecord(raw)) {
    return out;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    }
  }
  return out;
}

function parseSettings(raw: unknown): Record<string, StructureSettingValue> {
  const out: Record<string, StructureSettingValue> = {};
  if (!isRecord(raw)) {
    return out;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    } else if (Array.isArray(v) && v.every((item): item is string => typeof item === "string")) {
      out[k] = v;
    }
  }
  return out;
}

function parseStandingActions(args: JsonRecord): StandingOrderAction[] {
  const rawList = readStringArray(args, "actions");
  const single = readString(args, "action");
  const texts = rawList && rawList.length > 0 ? rawList : [single ?? "standby(sealed)"];
  return texts.map((entry): StandingOrderAction => {
    const low = entry.toLowerCase();
    if (low.includes("recharge")) {
      return { tool: "service", target: "self", action: "recharge" };
    }
    if (low.includes("repair")) {
      return { tool: "service", target: "self", action: "repair" };
    }
    return { tool: "standby", mode: low.includes("normal") ? "normal" : "sealed" };
  });
}

function parseStandingRule(args: JsonRecord): StandingOrderRule {
  const id = readString(args, "id") ?? readString(args, "rule_id") ?? "1";
  const condStr = (readString(args, "condition") ?? "battery_pct < 20").toLowerCase();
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
  } else if (condStr.includes("hull")) {
    condition = "hull_below";
  }
  return { id, condition, threshold, weatherKind, actions: parseStandingActions(args) };
}

function mapControlTool(name: string, a: JsonRecord): ToolCallInput | null {
  if (name === "nvram_log") {
    const rawOp = readString(a, "op") ?? readString(a, "mode") ?? "append";
    const mode = rawOp === "replace" || rawOp === "clear" ? "replace" : "append";
    const content = rawOp === "clear" ? "" : (readString(a, "content") ?? "");
    return { tool: "nvram_log", mode, content };
  }
  if (name === "standing_order") {
    const rawOp = readString(a, "op");
    if (rawOp === "list") {
      return null;
    }
    const op = rawOp === "remove" || rawOp === "clear" ? rawOp : "set";
    return {
      tool: "standing_order",
      op,
      rule: op === "set" ? parseStandingRule(a) : undefined,
      ruleId: readString(a, "id") ?? readString(a, "rule_id"),
    };
  }
  if (name === "ack_directive") {
    return {
      tool: "ack_directive",
      directiveId: readString(a, "directive_id") ?? "",
      status: findAckStatus(readString(a, "status")),
      reason: readString(a, "reason") ?? "",
    };
  }
  if (name === "abort") {
    return { tool: "abort", taskId: readString(a, "task_id") };
  }
  if (name === "configure") {
    return {
      tool: "configure",
      structureId: readString(a, "structure") ?? readString(a, "structure_id") ?? "",
      settings: parseSettings(a["settings"]),
    };
  }
  return null;
}

function mapSensorRadioTool(name: string, a: JsonRecord, unit: AgentUnit): ToolCallInput | null {
  if (name === "survey") {
    return { tool: "survey", radius: readNumber(a, "radius") };
  }
  if (name === "inspect") {
    const raw = stripH3Prefix(readString(a, "target")) ?? unit.h3Index;
    const targetId = raw.includes("bio-vault") || raw.includes("bio_vault") ? "bio_vault" : raw;
    return { tool: "inspect", targetId };
  }
  if (name === "listen") {
    return { tool: "listen", channel: readString(a, "channel") ?? "scan" };
  }
  if (name === "transmit") {
    const message = readString(a, "message") ?? "";
    const channel = readString(a, "channel");
    const rawScope = readString(a, "scope");
    const scope =
      rawScope === "node" || rawScope === "orbital_beacon" || rawScope === "regional" || rawScope === "local"
        ? rawScope
        : channel
          ? "regional"
          : "local";
    const urgent = a["urgent"] === true;
    const rawShare = readStringArray(a, "share_h3");
    const shareH3 = rawShare ? rawShare.map((h) => stripH3Prefix(h) ?? h).filter((h) => h.length > 0).slice(0, 6) : undefined;
    return {
      tool: "transmit",
      message,
      scope,
      ...(channel ? { channel } : {}),
      ...(urgent ? { urgent } : {}),
      ...(shareH3 && shareH3.length > 0 ? { shareH3 } : {}),
    };
  }
  return null;
}

function mapCargoTool(a: JsonRecord): ToolCallInput {
  const rawOp = readString(a, "op");
  const op =
    rawOp === "pickup" || rawOp === "deposit" || rawOp === "withdraw" ||
    rawOp === "escrow_offer" || rawOp === "escrow_accept" || rawOp === "escrow_cancel"
      ? rawOp
      : "drop";
  const rawItem = readString(a, "item");
  const item = rawItem === "all" ? "all" : (findMaterial(rawItem) ?? "scrap_steel");
  const requestItem = findMaterial(readString(a, "request_item"));
  const requestQty = readNumber(a, "request_qty");
  const offerId = readString(a, "offer_id");
  const targetNodeId = readString(a, "target_node_id");
  return {
    tool: "cargo", op, item, qty: readNumber(a, "qty"), targetId: readString(a, "target"),
    ...(requestItem ? { requestItem } : {}),
    ...(requestQty !== undefined ? { requestQty } : {}),
    ...(offerId ? { offerId } : {}),
    ...(targetNodeId ? { targetNodeId } : {}),
  };
}

function mapMobilityWorkTool(name: string, a: JsonRecord, unit: AgentUnit): ToolCallInput | null {
  if (name === "navigate") {
    return { tool: "navigate", targetH3: stripH3Prefix(readString(a, "target_h3") ?? readString(a, "targetH3")) ?? unit.h3Index };
  }
  if (name === "extract") {
    const rawMat = readString(a, "material");
    const material = rawMat === "biomass" ? "biomass" : (findMaterial(rawMat) ?? "scrap_steel");
    return { tool: "extract", material, targetKg: readNumber(a, "target_kg") ?? 20, mode: readString(a, "mode") === "strip" ? "strip" : "selective" };
  }
  if (name === "scavenge") return { tool: "scavenge", ruinId: readString(a, "ruin") };
  return name === "cargo" ? mapCargoTool(a) : null;
}

function mapServiceTool(a: JsonRecord, state: WorldState): ToolCallInput {
  const rawAct = readString(a, "action");
  const action =
    rawAct === "repair" || rawAct === "retrofit" || rawAct === "upgrade" || rawAct === "tow"
      ? rawAct
      : "recharge";
  const rawTarget = readString(a, "target") ?? "self";
  const peer = action === "tow" ? Object.values(state.agents).find((u) => u.agentId === rawTarget || u.callsign === rawTarget) : undefined;
  const targetH3 = stripH3Prefix(readString(a, "target_h3") ?? readString(a, "targetH3"));
  return {
    tool: "service",
    targetId: peer?.agentId ?? rawTarget,
    action,
    module: findRetrofit(readString(a, "module")),
    removeModule: readString(a, "retrofit_op") === "remove",
    ...(targetH3 ? { targetH3 } : {}),
  };
}

function mapFabSocialTool(name: string, a: JsonRecord, state: WorldState, unit: AgentUnit): ToolCallInput | null {
  if (name === "build") {
    return { tool: "build", template: readString(a, "template") ?? "", params: parseBuildParams(a["params"]), siteH3: stripH3Prefix(readString(a, "site")) };
  }
  if (name === "dismantle") {
    return { tool: "dismantle", structureId: readString(a, "structure") ?? readString(a, "structure_id") ?? "" };
  }
  if (name === "service") {
    return mapServiceTool(a, state);
  }
  if (name === "give") {
    const ref = readString(a, "target") ?? "";
    const peer = Object.values(state.agents).find((u) => u.agentId === ref || u.callsign === ref);
    return { tool: "give", targetAgentId: peer?.agentId ?? ref, item: findMaterial(readString(a, "item")) ?? "scrap_steel", qty: readNumber(a, "qty") ?? 1 };
  }
  if (name === "standby") {
    return { tool: "standby", mode: readString(a, "mode") === "sealed" ? "sealed" : "normal", durationMin: readNumber(a, "duration") ?? readNumber(a, "duration_min") };
  }
  return name === "engage" ? mapEngageTool(a, unit) : null;
}

function mapEngageTool(a: JsonRecord, unit: AgentUnit): ToolCallInput {
  const verb = findEngageVerb(readString(a, "verb"));
  const raw = stripH3Prefix(readString(a, "target")) ?? unit.h3Index;
  const targetId = raw.includes("bio-vault") || raw.includes("bio_vault") || raw.includes("cryo") ? "vault_cryo_core" : raw;
  const confirm = a["confirm_destructive"] === true || a["confirm_irreversible"] === true;
  return {
    tool: "engage",
    verb,
    targetId,
    radiusKm: readNumber(a, "radius_km"),
    confirmIrreversible: confirm,
  };
}

export function translateMcpToolCall(
  name: string,
  args: JsonRecord,
  state: WorldState,
  unit: AgentUnit,
): ToolCallInput | null {
  return (
    mapControlTool(name, args) ??
    mapSensorRadioTool(name, args, unit) ??
    mapMobilityWorkTool(name, args, unit) ??
    mapFabSocialTool(name, args, state, unit)
  );
}
