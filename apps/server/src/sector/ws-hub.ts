/**
 * Hibernatable WebSocket hub for `SectorDO`.
 * Every socket's metadata is persisted via `ws.serializeAttachment()` / `deserializeAttachment()`
 * so eviction between messages never loses role, unit_id, or cursor state.
 */

import {
  PROTOCOL_VERSION,
  agentSocketTag,
  type ServerMessage,
  type ToolSchema,
  type WakePacket,
} from "@revirra/link/protocol";
import type { DoStateLike, HibernatableWebSocketLike } from "../cf-types.ts";
import { isRecord, readNumber, readString } from "../util.ts";

export interface SocketAttachment {
  role: "spectator" | "agent";
  unit_id: string | null;
  cursor_subtick: number;
}

export function acceptSpectatorSocket(
  state: DoStateLike,
  ws: HibernatableWebSocketLike,
  cursorSubtick: number,
): void {
  const attachment: SocketAttachment = { role: "spectator", unit_id: null, cursor_subtick: cursorSubtick };
  state.acceptWebSocket(ws, ["spectator"]);
  ws.serializeAttachment(attachment);
}

export function acceptAgentSocket(
  state: DoStateLike,
  ws: HibernatableWebSocketLike,
  unitId: string,
  cursorSubtick: number,
  welcome: { systemPrompt: string; tools: ToolSchema[] },
): void {
  const attachment: SocketAttachment = { role: "agent", unit_id: unitId, cursor_subtick: cursorSubtick };
  state.acceptWebSocket(ws, [agentSocketTag(unitId)]);
  ws.serializeAttachment(attachment);
  const frame: ServerMessage = {
    type: "WELCOME",
    protocol_version: PROTOCOL_VERSION,
    unit_id: unitId,
    system_prompt: welcome.systemPrompt,
    tools: welcome.tools,
  };
  ws.send(JSON.stringify(frame));
}

export function readSocketAttachment(ws: HibernatableWebSocketLike): SocketAttachment | null {
  const raw = ws.deserializeAttachment();
  if (!isRecord(raw)) {
    return null;
  }
  const role = readString(raw, "role");
  const cursor = readNumber(raw, "cursor_subtick");
  if ((role !== "spectator" && role !== "agent") || cursor === undefined) {
    return null;
  }
  const unitId = readString(raw, "unit_id") ?? null;
  return { role, unit_id: unitId, cursor_subtick: cursor };
}

export function broadcastSpectatorDiff(state: DoStateLike, diff: Record<string, unknown>, subtick: number): number {
  const sockets = state.getWebSockets("spectator");
  if (sockets.length === 0) {
    return 0;
  }
  const payload = diff["type"] === "SUBTICK_DIFF"
    ? JSON.stringify({ ...diff, subtick })
    : JSON.stringify({ type: "SUBTICK_DIFF", subtick, ...diff });
  let delivered = 0;
  for (const ws of sockets) {
    const meta = readSocketAttachment(ws);
    if (meta) {
      ws.serializeAttachment({ ...meta, cursor_subtick: subtick });
    }
    ws.send(payload);
    delivered += 1;
  }
  return delivered;
}

export function pushAgentWakePacket(state: DoStateLike, unitId: string, packet: WakePacket): boolean {
  const sockets = state.getWebSockets(agentSocketTag(unitId));
  if (sockets.length === 0) {
    return false;
  }
  const payload = JSON.stringify(packet);
  for (const ws of sockets) {
    ws.send(payload);
  }
  return true;
}
