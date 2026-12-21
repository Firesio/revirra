/** Default socket adapter over Node's built-in WebSocket (supports upgrade headers). */

import type { SocketFactory } from "./client.ts";

export const nodeSocketFactory: SocketFactory = (url, headers, handlers) => {
  const socket = new WebSocket(url, { headers });
  socket.addEventListener("open", () => handlers.onOpen());
  socket.addEventListener("message", (event) => {
    if (typeof event.data === "string") {
      handlers.onMessage(event.data);
    }
  });
  // `close` always follows `error`/failed upgrades, which is where reconnect is driven.
  socket.addEventListener("close", (event) => handlers.onClose(event.code, event.reason));
  return {
    send: (data) => socket.send(data),
    close: () => socket.close(),
  };
};
