/** Hibernatable spectator WebSockets: idle viewers do not keep `WorldDO` in memory. */

import type { DoStateLike, HibernatableWebSocketLike, JsonRecord } from "../cf-types.ts";

const SPECTATOR_TAG = "spectator";

export function acceptSpectatorSocket(state: DoStateLike, ws: HibernatableWebSocketLike): void {
  state.acceptWebSocket(ws, [SPECTATOR_TAG]);
  ws.serializeAttachment({ kind: SPECTATOR_TAG });
}

export function countSpectators(state: DoStateLike): number {
  return state.getWebSockets(SPECTATOR_TAG).length;
}

export function broadcastToSpectators(state: DoStateLike, message: JsonRecord): void {
  const payload = JSON.stringify(message);
  for (const ws of state.getWebSockets(SPECTATOR_TAG)) ws.send(payload);
}
