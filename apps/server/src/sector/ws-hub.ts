/**
 * Hibernatable spectator WebSockets for `SectorDO`. Socket metadata is persisted with
 * `ws.serializeAttachment()` so eviction between messages keeps the cursor.
 */

import type { DoStateLike, HibernatableWebSocketLike, JsonRecord } from "../cf-types.ts";

const SPECTATOR_TAG = "spectator";

export function acceptSpectatorSocket(state: DoStateLike, ws: HibernatableWebSocketLike, cursorSubtick: number): void {
  state.acceptWebSocket(ws, [SPECTATOR_TAG]);
  ws.serializeAttachment({ cursor_subtick: cursorSubtick });
}

export function broadcastSpectatorDiff(state: DoStateLike, buildDiff: () => JsonRecord, subtick: number): number {
  const sockets = state.getWebSockets(SPECTATOR_TAG);
  if (sockets.length === 0) {
    return 0;
  }
  const payload = JSON.stringify({ type: "SUBTICK_DIFF", ...buildDiff(), subtick });
  for (const ws of sockets) {
    ws.serializeAttachment({ cursor_subtick: subtick });
    ws.send(payload);
  }
  return sockets.length;
}
