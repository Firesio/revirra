/** `McpWorldBridge` backed by the world's Durable Object. */

import type { WorldDO } from "../world/world-do.ts";
import { worldStub } from "../world-stub.ts";
import { isRecord, parseJson, readString, type JsonRecord } from "../util.ts";
import type { ChassisBriefing } from "../world/world-types.ts";
import type { McpReply, McpWorldBridge, McpTelemetryDelta, NodeBriefing } from "./types.ts";

const NO_SIGNAL = "[CARRIER: NO_SIGNAL] surface uplink not ready; retry shortly";

async function rpc(stub: DurableObjectStub<WorldDO>, path: string, body: JsonRecord): Promise<{ status: number; body: JsonRecord }> {
  const res = await stub.fetch(new Request(`https://world.internal${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const parsed = parseJson(await res.text());
  return { status: res.status, body: isRecord(parsed) ? parsed : {} };
}

function decodeDelta(raw: unknown): McpTelemetryDelta {
  if (!isRecord(raw)) return { telemetry: "", rf_messages: [] };
  const messages = Array.isArray(raw["rf_messages"]) ? raw["rf_messages"].filter(isRecord) : [];
  return {
    telemetry: readString(raw, "telemetry") ?? "",
    rf_messages: messages.map((m) => ({ src: readString(m, "src") ?? "", body: readString(m, "body") ?? "" })),
  };
}

function decodeReply(body: JsonRecord): McpReply {
  return {
    ok: body["ok"] === true,
    result: readString(body, "result") ?? (body["ok"] === true ? "" : NO_SIGNAL),
    delta: decodeDelta(body["delta"]),
    unitId: readString(body, "unit_id"),
  };
}

function isBriefing(value: unknown): value is ChassisBriefing {
  return isRecord(value) && typeof value["unit_id"] === "string" && typeof value["statusText"] === "string" && typeof value["ordersText"] === "string";
}

function decodeNode(body: JsonRecord): NodeBriefing | null {
  const nodeId = readString(body, "node_id");
  const units = body["units"];
  if (!nodeId || typeof body["max_units"] !== "number" || !Array.isArray(units)) return null;
  return { node_id: nodeId, max_units: body["max_units"], units: units.filter(isBriefing) };
}

export function createWorldBridge(env: Env): McpWorldBridge {
  const stub = worldStub(env);
  return {
    async node(sponsorId) {
      return decodeNode((await rpc(stub, "/rpc/mcp-node", { sponsor_id: sponsorId })).body);
    },
    async deploy(sponsorId, args) {
      const { body } = await rpc(stub, "/rpc/sponsor", { kind: "deploy", sponsor_id: sponsorId, payload: args });
      const unitId = readString(body, "unit_id");
      const h3Index = readString(body, "h3_index");
      const place = readString(body, "place");
      return body["ok"] === true && unitId && h3Index && place ? { ok: true, unitId, h3Index, place, surroundings: readString(body, "surroundings") ?? "" } : { ok: false, error: readString(body, "error") ?? "unavailable" };
    },
    async execute(sponsorId, command) {
      const { body } = await rpc(stub, "/rpc/mcp-call", { sponsor_id: sponsorId, unit_id: command.unitId, tool_name: command.toolName, args: command.args, diag_note: command.diagNote });
      return decodeReply(body);
    },
    async awaitTelemetry(sponsorId, unitId, maxWaitS) {
      return decodeReply((await rpc(stub, "/rpc/mcp-await", { sponsor_id: sponsorId, unit_id: unitId, max_wait_s: maxWaitS })).body);
    },
  };
}
