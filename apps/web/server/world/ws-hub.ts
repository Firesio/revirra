/** Hibernatable spectator WebSockets: idle viewers do not keep `WorldDO` in memory. */

import type { JsonRecord } from "../util.ts";

const SPECTATOR_TAG = "spectator";

export function acceptSpectatorSocket(state: DurableObjectState, ws: WebSocket): void {
  state.acceptWebSocket(ws, [SPECTATOR_TAG]);
  ws.serializeAttachment({ kind: SPECTATOR_TAG });
}

export function countSpectators(state: DurableObjectState): number {
  return state.getWebSockets(SPECTATOR_TAG).length;
}

export function broadcastToSpectators(state: DurableObjectState, message: JsonRecord): void {
  const payload = JSON.stringify(message);
  for (const ws of state.getWebSockets(SPECTATOR_TAG)) ws.send(payload);
}
