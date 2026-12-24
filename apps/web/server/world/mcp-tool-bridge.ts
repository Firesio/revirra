/**
 * MCP hardware tools -> `@revirra/kernel` commands. Arguments already fit the published schema;
 * names the world does not know are refused here with the ones it does.
 */

import { CATALOGUE } from "@revirra/catalogue";
import {
  MATERIALS_ON_EARTH,
  RETROFIT_IDS,
  plannedH3,
  sanitizeNodeId,
  type AgentUnit,
  type MaterialId,
  type StructureSettingValue,
  type ToolCallInput,
  type WorldState,
} from "@revirra/kernel";
import { isRecord, readNumber, readString, readStringArray, type JsonRecord } from "../util.ts";
import { cellAt, isGroundCell } from "./earth-grid.ts";
import { isDrivable } from "./ground-loader.ts";
import { standingOrderCall } from "./standing-order-tool.ts";

/** A hardware command, or the answer the console gives by itself. */
type MappedCall = ToolCallInput | { readonly reply: string };

interface CallContext {
  readonly a: JsonRecord;
  readonly state: WorldState;
  readonly unit: AgentUnit;
}

const refuse = (message: string): MappedCall => ({ reply: `[CMD_REJECTED] ${message}` });

const text = (a: JsonRecord, key: string): string => readString(a, key)?.trim() ?? "";

const readCellId = (a: JsonRecord, key: string): string => text(a, key).replace(/^h3:/i, "");

function oneOf<T extends string>(known: readonly T[], raw: string): T | undefined {
  return known.find((k) => k === raw);
}

const unknownMaterial = (raw: string): MappedCall => refuse(`${raw ? `no material called ${raw.slice(0, 40)}` : "say which material"}. Materials: ${MATERIALS_ON_EARTH.join(", ")}`);

/** Chassis answer to their id and to their callsign. An id wins, so no callsign can stand in for one. */
function peerId(state: WorldState, ref: string): string {
  if (state.agents[ref]) return ref;
  const wanted = ref.toLowerCase();
  return Object.values(state.agents).find((u) => u.callsign.toLowerCase() === wanted)?.agentId ?? ref;
}

/** A channel name is read by whoever scans for carriers, so it holds nothing but a plain name. */
const CHANNEL_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const badChannel = (): MappedCall => refuse("channel must be a plain name of up to 32 letters, digits, - or _");

function mapSettings(raw: unknown): Record<string, StructureSettingValue> {
  const out: Record<string, StructureSettingValue> = {};
  for (const [key, v] of Object.entries(isRecord(raw) ? raw : {})) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[key] = v;
    else if (Array.isArray(v)) out[key] = v.filter((item): item is string => typeof item === "string");
  }
  return out;
}

function mapNvramLog({ a }: CallContext): MappedCall {
  const op = text(a, "op");
  const content = readString(a, "content") ?? "";
  if (op !== "clear" && content.trim() === "") return refuse("content is missing: nothing was changed");
  return { tool: "nvram_log", mode: op === "append" ? "append" : "replace", content: op === "clear" ? "" : content };
}

function mapAck({ a }: CallContext): MappedCall {
  const status = oneOf(["ACCEPT", "DEFER", "MODIFY", "DECLINE"], text(a, "status"));
  return status ? { tool: "ack_directive", directiveId: text(a, "directive_id"), status, reason: text(a, "reason") } : refuse("status must be ACCEPT, DEFER, MODIFY or DECLINE");
}

function mapTransmit({ a }: CallContext): MappedCall {
  const scope = oneOf(["local", "regional", "node", "orbital_beacon"], text(a, "scope"));
  if (!scope) return refuse("scope must be local, regional, node or orbital_beacon");
  const channel = text(a, "channel");
  if (channel && !CHANNEL_NAME.test(channel)) return badChannel();
  const shareH3 = (readStringArray(a, "share_h3") ?? []).map((h) => h.trim().replace(/^h3:/i, ""));
  const unreadable = shareH3.find((h3) => !isGroundCell(h3));
  if (unreadable !== undefined) return refuse(`share_h3 holds ${unreadable.slice(0, 40)}, which is no cell id`);
  return {
    tool: "transmit",
    message: text(a, "message"),
    scope,
    ...(channel ? { channel } : {}),
    ...(a["urgent"] === true ? { urgent: true } : {}),
    ...(shareH3.length > 0 ? { shareH3 } : {}),
  };
}

/** A `plate_id` on `cargo`, `give` or `dismantle` moves or breaks that inscribed plate. */
function mapPlateMove(name: string, { a, state }: CallContext): MappedCall {
  const plateId = text(a, "plate_id");
  const target = text(a, "target");
  if (name === "dismantle") return { tool: "move_plate", op: "break", plateId };
  if (name === "give") return { tool: "move_plate", op: "give", plateId, targetId: peerId(state, target) };
  const op = text(a, "op");
  if (op === "pickup" || op === "withdraw") return { tool: "move_plate", op: "take", plateId };
  if (op !== "drop" && op !== "deposit") return refuse("a plate can be picked up, dropped, deposited or withdrawn, not offered in escrow");
  return { tool: "move_plate", op: "put", plateId, ...(target ? { targetId: target } : {}) };
}

function mapCargo({ a }: CallContext): MappedCall {
  const op = oneOf(["pickup", "drop", "deposit", "withdraw", "escrow_offer", "escrow_accept", "escrow_cancel"], text(a, "op"));
  if (!op) return refuse("op is missing");
  const settlesOffer = op === "escrow_accept" || op === "escrow_cancel";
  const item = settlesOffer ? "all" : oneOf<MaterialId | "all">([...MATERIALS_ON_EARTH, "all"], text(a, "item"));
  if (!item) return unknownMaterial(text(a, "item"));
  const wanted = text(a, "request_item");
  const requestItem = oneOf(MATERIALS_ON_EARTH, wanted);
  if (wanted && !requestItem) return unknownMaterial(wanted);
  const target = text(a, "target");
  const requestQty = readNumber(a, "request_qty");
  const offerId = text(a, "offer_id");
  // Node ids are lower-case slugs: an id written any other way would reserve the offer for nobody.
  const targetNodeId = sanitizeNodeId(text(a, "target_node_id").replace(/^node:/i, ""));
  return {
    tool: "cargo", op, item, qty: readNumber(a, "qty"),
    ...(target ? { targetId: target } : {}),
    ...(requestItem ? { requestItem } : {}),
    ...(requestQty !== undefined ? { requestQty } : {}),
    ...(offerId ? { offerId } : {}),
    ...(targetNodeId ? { targetNodeId } : {}),
  };
}

function mapExtract({ a }: CallContext): MappedCall {
  const material = oneOf<MaterialId | "biomass">([...MATERIALS_ON_EARTH, "biomass"], text(a, "material"));
  const targetKg = readNumber(a, "target_kg");
  if (!material) return unknownMaterial(text(a, "material"));
  return targetKg === undefined ? refuse("target_kg is missing") : { tool: "extract", material, targetKg, mode: text(a, "mode") === "strip" ? "strip" : "selective" };
}

/** The cell a drive or a lift is aimed at: an H3 id, or the cell under a latitude and longitude. */
export function readTargetCell(a: JsonRecord): string | null {
  const id = readCellId(a, "target_h3");
  if (id) return isGroundCell(id) ? id : null;
  const lat = readNumber(a, "lat");
  const lon = readNumber(a, "lon");
  return lat === undefined || lon === undefined ? null : cellAt({ lat, lon });
}

/** Queued travel sets out from where the work before it ends. */
function mapTravel(tool: "navigate" | "lift", { a, unit }: CallContext): MappedCall {
  const targetH3 = readTargetCell(a);
  if (!targetH3) return refuse("no such place: give target_h3 (an H3 resolution 7 cell id) or lat and lon");
  if (tool === "navigate" && !isDrivable(plannedH3(unit), targetH3)) {
    return refuse("the drive computer plans about 60 km at a time: go in stages, or use lift for long distances");
  }
  return { tool, targetH3 };
}

function mapBuild({ a }: CallContext): MappedCall {
  const template = text(a, "template");
  const known = Object.keys(CATALOGUE.designs);
  return known.includes(template) ? { tool: "build", template } : refuse(`no structure called ${template.slice(0, 40)}. Structures: ${known.join(", ")}`);
}

function mapService({ a, state }: CallContext): MappedCall {
  const action = oneOf(["recharge", "repair", "wash", "retrofit", "upgrade", "tow"], text(a, "action"));
  if (!action) return refuse("action must be recharge, repair, wash, retrofit, upgrade or tow");
  const module = oneOf(RETROFIT_IDS, text(a, "module"));
  if (action === "retrofit" && !module) return refuse(`retrofit needs module, one of ${RETROFIT_IDS.join(", ")}`);
  const targetH3 = readCellId(a, "target_h3");
  if (action === "tow" && !isGroundCell(targetH3)) return refuse("tow needs target_h3, the id of a cell next to this one");
  const kwh = readNumber(a, "kwh");
  if (kwh !== undefined && kwh <= 0) return refuse("kwh must be above 0");
  return {
    tool: "service",
    targetId: peerId(state, text(a, "target")),
    action,
    ...(module ? { module } : {}),
    removeModule: text(a, "retrofit_op") === "remove",
    ...(targetH3 ? { targetH3 } : {}),
    ...(kwh === undefined ? {} : { kwh }),
  };
}

function mapGive({ a, state }: CallContext): MappedCall {
  const item = oneOf(MATERIALS_ON_EARTH, text(a, "item"));
  const qty = readNumber(a, "qty");
  if (!item) return unknownMaterial(text(a, "item"));
  return qty === undefined ? refuse("qty is missing") : { tool: "give", targetAgentId: peerId(state, text(a, "target")), item, qty };
}

function mapEngage({ a, state }: CallContext): MappedCall {
  const verb = oneOf(["occupy", "jam", "sabotage", "salvage"], text(a, "verb"));
  if (!verb) return refuse("verb must be occupy, jam, sabotage or salvage");
  if (verb !== "jam" && !text(a, "target")) return refuse("target is missing: only jam works without one");
  return {
    tool: "engage",
    verb,
    targetId: peerId(state, readCellId(a, "target")),
    radiusKm: readNumber(a, "radius_km"),
    confirmIrreversible: a["confirm_destructive"] === true,
  };
}

const MAPPERS: Readonly<Record<string, (ctx: CallContext) => MappedCall>> = {
  nvram_log: mapNvramLog,
  ack_directive: mapAck,
  abort: ({ a }) => ({ tool: "abort", taskId: text(a, "task_id") }),
  configure: ({ a }) => ({ tool: "configure", structureId: text(a, "structure"), settings: mapSettings(a["settings"]) }),
  standing_order: ({ a, unit }) => standingOrderCall(a, unit),
  survey: ({ a }) => ({ tool: "survey", radius: readNumber(a, "radius") }),
  inspect: ({ a, state }) => ({ tool: "inspect", targetId: peerId(state, readCellId(a, "target")) }),
  listen: ({ a }) => (CHANNEL_NAME.test(text(a, "channel")) ? { tool: "listen", channel: text(a, "channel") } : badChannel()),
  transmit: mapTransmit,
  navigate: (ctx) => mapTravel("navigate", ctx),
  lift: (ctx) => mapTravel("lift", ctx),
  extract: mapExtract,
  scavenge: () => ({ tool: "scavenge" }),
  cargo: mapCargo,
  build: mapBuild,
  dismantle: ({ a }) => (text(a, "structure") ? { tool: "dismantle", structureId: text(a, "structure") } : refuse("say what to take apart: structure or plate_id")),
  service: mapService,
  give: mapGive,
  inscribe: ({ a }) => ({ tool: "inscribe", text: readString(a, "text"), copyOf: text(a, "copy_of") || undefined }),
  standby: ({ a }) => ({ tool: "standby", mode: text(a, "mode") === "sealed" ? "sealed" : "normal", durationMin: readNumber(a, "duration") }),
  engage: mapEngage,
};

const PLATE_TOOLS: ReadonlySet<string> = new Set(["cargo", "give", "dismantle"]);

export function translateMcpToolCall(name: string, args: JsonRecord, state: WorldState, unit: AgentUnit): MappedCall {
  const ctx = { a: args, state, unit };
  if (PLATE_TOOLS.has(name) && text(args, "plate_id")) return mapPlateMove(name, ctx);
  return MAPPERS[name]?.(ctx) ?? refuse(`no tool called ${name.slice(0, 40)}`);
}
