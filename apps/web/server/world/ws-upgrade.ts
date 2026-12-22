/** Answers a WebSocket upgrade: the server end is handed to the caller, the client end to the browser. */
export function createWebSocketUpgradeResponse(acceptServerSocket: (serverSocket: WebSocket) => void): Response {
  const [client, server] = Object.values(new WebSocketPair());
  if (!client || !server) throw new Error("WebSocketPair has two ends");
  acceptServerSocket(server);
  return new Response(null, { status: 101, webSocket: client });
}
