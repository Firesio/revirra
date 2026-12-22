/** `McpSectorBridge` backed by the sector Durable Object. */

import type { Env, JsonRecord, SectorDoStub } from "../cf-types.ts";
import { isRecord, parseJson, readString } from "../util.ts";
import type { ChassisBriefing } from "../sector/sector-types.ts";
import type { McpReply, McpSectorBridge, McpTelemetryDelta, NodeBriefing } from "./types.ts";

const POLL_INTERVAL_MS = 1_200;
const MAX_WAIT_S = 25;
const NO_SIGNAL = "[CARRIER: NO_SIGNAL] sector uplink not ready; retry shortly";

async function rpc(stub: SectorDoStub, path: string, body: JsonRecord): Promise<{ status: number; body: JsonRecord }> {
  const res = await stub.fetch(new Request(`https://sector.internal${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const parsed = parseJson(await res.text());
  return { status: res.status, body: isRecord(parsed) ? parsed : {} };
}

function decodeDelta(raw: unknown): McpTelemetryDelta {
  if (!isRecord(raw)) return { telemetry: "", rf_messages: [], pending_count: 0 };
  const messages = Array.isArray(raw["rf_messages"]) ? raw["rf_messages"].filter(isRecord) : [];
  return {
    telemetry: readString(raw, "telemetry") ?? "",
    rf_messages: messages.map((m) => ({ src: readString(m, "src") ?? "", body: readString(m, "body") ?? "" })),
    pending_count: typeof raw["pending_count"] === "number" ? raw["pending_count"] : 0,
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
  return isRecord(value) && typeof value["unit_id"] === "string" && typeof value["telemetry"] === "string" && typeof value["ordersText"] === "string";
}

function decodeNode(body: JsonRecord): NodeBriefing | null {
  const nodeId = readString(body, "node_id");
  const units = body["units"];
  if (!nodeId || typeof body["max_units"] !== "number" || !Array.isArray(units)) return null;
  return { node_id: nodeId, max_units: body["max_units"], units: units.filter(isBriefing) };
}

function hasSignal(delta: McpTelemetryDelta): boolean {
  return delta.rf_messages.length > 0 || delta.telemetry.includes("DELTA_EVENTS:") || delta.telemetry.includes("task idle");
}

/** Bounded long poll held in the stateless Worker so the Durable Object stays free. */
async function pollTelemetry(stub: SectorDoStub, sponsorId: string, unitId: string | undefined, maxWaitS: number): Promise<McpReply> {
  const deadline = Date.now() + Math.max(1, Math.min(MAX_WAIT_S, maxWaitS)) * 1000;
  for (let first = true; ; first = false) {
    const res = await rpc(stub, "/rpc/mcp-await", { sponsor_id: sponsorId, unit_id: unitId, first });
    const reply = decodeReply(res.body);
    if (!reply.ok || hasSignal(reply.delta) || Date.now() + POLL_INTERVAL_MS >= deadline) return reply;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

export function createSectorBridge(env: Env, sectorId: string): McpSectorBridge {
  const stub = env.SECTOR_DO.getByName(sectorId);
  return {
    async node(sponsorId) {
      return decodeNode((await rpc(stub, "/rpc/mcp-node", { sponsor_id: sponsorId })).body);
    },
    async deploy(sponsorId, args) {
      const { body } = await rpc(stub, "/rpc/sponsor", { kind: "deploy", sponsor_id: sponsorId, payload: args });
      const unitId = readString(body, "unit_id");
      return body["ok"] === true && unitId ? { ok: true, unitId } : { ok: false, error: readString(body, "error") ?? "unavailable" };
    },
    async execute(sponsorId, command) {
      const { body } = await rpc(stub, "/rpc/mcp-call", { sponsor_id: sponsorId, unit_id: command.unitId, tool_name: command.toolName, args: command.args, diag_note: command.diagNote });
      return decodeReply(body);
    },
    awaitTelemetry: (sponsorId, unitId, maxWaitS) => pollTelemetry(stub, sponsorId, unitId, maxWaitS),
  };
}
