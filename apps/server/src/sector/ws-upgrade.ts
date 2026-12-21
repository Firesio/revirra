/** Minimal workerd `WebSocketPair` upgrade helper isolated from Node test paths. */

import type { HibernatableWebSocketLike } from "../cf-types.ts";

interface WorkerdWebSocketPair {
  0: HibernatableWebSocketLike;
  1: HibernatableWebSocketLike;
}

interface WorkerdResponseInit extends ResponseInit {
  webSocket?: HibernatableWebSocketLike;
}

declare const WebSocketPair: (new () => WorkerdWebSocketPair) | undefined;

export function createWebSocketUpgradeResponse(
  acceptServerSocket: (serverSocket: HibernatableWebSocketLike) => Promise<void>,
): Promise<Response> {
  return buildUpgrade(acceptServerSocket);
}

async function buildUpgrade(
  acceptServerSocket: (serverSocket: HibernatableWebSocketLike) => Promise<void>,
): Promise<Response> {
  if (typeof WebSocketPair === "undefined") {
    return new Response(JSON.stringify({ error: "websocket_pair_unavailable" }), {
      status: 501,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
  const pair = new WebSocketPair();
  const clientSocket = pair[0];
  const serverSocket = pair[1];
  await acceptServerSocket(serverSocket);
  const init: WorkerdResponseInit = { status: 101, webSocket: clientSocket };
  return new Response(null, init);
}
