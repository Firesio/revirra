/**
 * Connection lifecycle: one authenticated Hibernatable Agent WebSocket, reconnected with
 * capped exponential backoff + jitter. The `LinkSession` outlives sockets so wake_nonce
 * dedupe survives reconnects.
 */

import type { LLMProviderPort } from "./llm.ts";
import {
  CLOSE_SUPERSEDED,
  CLOSE_UNAUTHORIZED,
  agentAuthHeader,
  buildAgentSocketUrl,
  serializeClientMessage,
  type ClientMessage,
} from "./protocol.ts";
import { LinkSession } from "./session.ts";

export interface SocketHandlers {
  onOpen(): void;
  onMessage(data: string): void;
  onClose(code: number, reason: string): void;
}

export interface SocketPort {
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (url: string, headers: Record<string, string>, handlers: SocketHandlers) => SocketPort;

export interface BackoffPolicy {
  baseMs: number;
  maxMs: number;
}

export const DEFAULT_BACKOFF: BackoffPolicy = { baseMs: 1000, maxMs: 60_000 };

const FATAL_CLOSE_CODES: ReadonlySet<number> = new Set([CLOSE_UNAUTHORIZED, CLOSE_SUPERSEDED]);

export class LinkFatalError extends Error {}

export interface LinkTarget {
  /** `wss://host` base URL of the sector gateway. */
  url: string;
  /** `rvr_live_...` bearer token. Sent only as an Authorization header, never logged. */
  token: string;
  unitId: string;
}

export interface LinkClientDeps {
  socketFactory: SocketFactory;
  provider: LLMProviderPort;
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  /** Uniform [0, 1) source for backoff jitter. */
  random(): number;
  log(line: string): void;
  maxTokens: number;
  backoff?: BackoffPolicy;
}

interface ConnectOutcome {
  opened: boolean;
  code: number;
}

interface SocketState {
  socket: SocketPort | undefined;
  open: boolean;
}

/** Exponential backoff with 50-100% jitter: attempt 0 -> ~base, doubling up to `maxMs`. */
export function backoffDelayMs(attempt: number, random: number, policy: BackoffPolicy = DEFAULT_BACKOFF): number {
  const ceiling = Math.min(policy.maxMs, policy.baseMs * 2 ** attempt);
  return Math.round(ceiling * (0.5 + random / 2));
}

function sendIfOpen(state: SocketState, message: ClientMessage): boolean {
  if (!state.socket || !state.open) {
    return false;
  }
  state.socket.send(serializeClientMessage(message));
  return true;
}

function connectOnce(
  target: LinkTarget,
  deps: LinkClientDeps,
  session: LinkSession,
  state: SocketState,
  signal: AbortSignal,
): Promise<ConnectOutcome> {
  const url = buildAgentSocketUrl(target.url, target.unitId);
  const headers = { authorization: agentAuthHeader(target.token) };
  return new Promise((resolve) => {
    let opened = false;
    const handlers: SocketHandlers = {
      onOpen: () => {
        opened = true;
        state.open = true;
      },
      onMessage: (data) => void session.handleFrame(data),
      onClose: (code, reason) => {
        state.open = false;
        state.socket = undefined;
        deps.log(`connection closed (code ${code}${reason ? `, ${reason}` : ""})`);
        resolve({ opened, code });
      },
    };
    try {
      state.socket = deps.socketFactory(url, headers, handlers);
    } catch {
      resolve({ opened: false, code: 0 });
      return;
    }
    signal.addEventListener("abort", () => state.socket?.close(), { once: true });
  });
}

/** Runs until `signal` aborts; throws `LinkFatalError` on a terminal close code. */
export async function runLink(target: LinkTarget, deps: LinkClientDeps, signal: AbortSignal): Promise<void> {
  const state: SocketState = { socket: undefined, open: false };
  const session = new LinkSession({
    provider: deps.provider,
    send: (message) => sendIfOpen(state, message),
    log: deps.log,
    maxTokens: deps.maxTokens,
  });
  let attempt = 0;
  while (!signal.aborted) {
    const outcome = await connectOnce(target, deps, session, state, signal);
    if (signal.aborted) {
      return;
    }
    if (FATAL_CLOSE_CODES.has(outcome.code)) {
      throw new LinkFatalError(`server closed the link permanently (code ${outcome.code})`);
    }
    attempt = outcome.opened ? 0 : attempt + 1;
    const delay = backoffDelayMs(attempt, deps.random(), deps.backoff);
    deps.log(`reconnecting in ${delay} ms`);
    await deps.sleep(delay, signal);
  }
}
