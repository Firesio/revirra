/** Settings of a structure, sent by radio. Only the node that owns it may change them. */

import { emitEvent, markDirtyAgent, markDirtyStructure, sanitizeNodeId } from "../helpers/state-utils";
import type {
  AgentUnit,
  CommandExecutionResult,
  ConfigureInput,
  DomainEvent,
  StructureInstance,
  StructureSettingValue,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";
import { fail, succeed } from "./results";

const MAX_ALLOWED_NODES = 32;
const MAX_TAG_CHARS = 32;
const THROTTLED: ReadonlySet<string> = new Set(["slag_burner", "filter_tower"]);
const KNOWN_SETTINGS = "allow_nodes (list of node ids), grid_tag (letters, digits, space, - or _), locked (true or false), throttle (0 to 100 percent, slag_burner and filter_tower only), dig (a material, auto_digger only)";

export function handleConfigure(state: WorldState, agent: AgentUnit, input: ConfigureInput, events: DomainEvent[]): CommandExecutionResult {
  const s = state.structures[input.structureId];
  if (!s) {
    return fail("configure", "INVALID_TARGET", `[CMD_REJECTED] no structure ${input.structureId}`);
  }
  if (s.ownerNodeId !== agent.nodeId) {
    return fail("configure", "CMD_REJECTED", `[CMD_REJECTED] ${s.structureId} belongs to NODE:${s.ownerNodeId}: only its owner may configure it`);
  }
  const entries = Object.entries(input.settings);
  const refused = entries.find(([key, value]) => !isValidSetting(s, key, value));
  if (refused || entries.length === 0) {
    return fail("configure", "CMD_REJECTED", `[CMD_REJECTED] ${refused ? `cannot set ${refused[0]} to that value` : "nothing to set"}. Settings: ${KNOWN_SETTINGS}`);
  }
  const admitted = s.allowedNodes;
  for (const [key, value] of entries) applySetting(state, s, key, value);
  tellGuests(state, s, admitted, events);
  markDirtyStructure(state, s.structureId);
  emitEvent(state, events, {
    type: "CONFIGURED",
    agentId: agent.agentId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} configured ${s.structureId}`,
  });
  return succeed("configure", `[OK] ${s.structureId}: ${describeSettings(s)}`);
}

/** Whoever is let in or shut out hears it: an open door nobody knows of opens nothing. */
function tellGuests(state: WorldState, s: StructureInstance, before: readonly string[], events: DomainEvent[]): void {
  const at = `${s.template} ${s.structureId} at h3:${s.h3Index}`;
  const tell = (type: string, targetNodeId: string, summary: string): void => {
    if (targetNodeId !== s.ownerNodeId) emitEvent(state, events, { type, targetNodeId, structureId: s.structureId, h3Index: s.h3Index, summary });
  };
  for (const node of s.allowedNodes.filter((n) => !before.includes(n))) tell("ACCESS_OPENED", node, `NODE:${s.ownerNodeId} put NODE:${node} on the allow_nodes of its ${at}`);
  for (const node of before.filter((n) => !s.allowedNodes.includes(n))) tell("ACCESS_CLOSED", node, `NODE:${s.ownerNodeId} took NODE:${node} off the allow_nodes of its ${at}`);
}

function isValidSetting(s: StructureInstance, key: string, value: StructureSettingValue): boolean {
  switch (key) {
    case "allow_nodes":
      return Array.isArray(value) && value.length <= MAX_ALLOWED_NODES && value.every((node) => readNodeId(node).length > 0);
    case "grid_tag":
      // Every chassis that passes reads the tag: it is a plain name, never a line of text.
      return typeof value === "string" && value.trim().length <= MAX_TAG_CHARS && /^[A-Za-z0-9 _-]*$/.test(value.trim());
    case "locked":
      return typeof value === "boolean";
    case "throttle":
      return THROTTLED.has(s.template) && typeof value === "number" && value >= 0 && value <= 100;
    case "dig":
      return s.template === "auto_digger" && ALL_MATERIALS.some((m) => m === value);
    default:
      return false;
  }
}

/** Node ids are shown as `NODE:<id>`; both forms are read. */
function readNodeId(raw: string): string {
  return sanitizeNodeId(raw.trim().replace(/^node:/i, ""));
}

function applySetting(state: WorldState, s: StructureInstance, key: string, value: StructureSettingValue): void {
  if (key === "allow_nodes" && Array.isArray(value)) {
    s.allowedNodes = [...new Set(value.map(readNodeId))];
  } else if (key === "grid_tag" && typeof value === "string") {
    applyGridTag(state, s, value.trim());
  } else if (key === "locked" && typeof value === "boolean") {
    s.locked = value;
  } else if (key === "throttle" && typeof value === "number") {
    s.throttlePct = value;
  } else if (key === "dig") {
    s.digs = ALL_MATERIALS.find((m) => m === value);
  }
}

export function describeSettings(s: StructureInstance): string {
  return [
    s.locked ? "locked" : "open to all",
    s.allowedNodes.length > 0 ? `allow_nodes ${s.allowedNodes.join(", ")}` : "allow_nodes none",
    ...(s.gridTag ? [`grid_tag ${s.gridTag}`] : []),
    ...(s.throttlePct === undefined ? [] : [`throttle ${String(s.throttlePct)}%`]),
    ...(s.digs ? [`digs ${s.digs}`] : []),
  ].join(" · ");
}

/** A tag on a relay or a bay is also worn by every chassis of the node. */
function applyGridTag(state: WorldState, s: StructureInstance, tag: string): void {
  if (tag) s.gridTag = tag;
  else delete s.gridTag;
  if (s.template !== "radio_relay" && s.template !== "shelter_repair_bay") {
    return;
  }
  for (const unit of Object.values(state.agents)) {
    if (unit.nodeId !== s.ownerNodeId) continue;
    if (tag) unit.gridTag = tag;
    else delete unit.gridTag;
    markDirtyAgent(state, unit.agentId);
  }
}
