/** Reads the public world: one cached snapshot, then a live stream of changes, and details on demand. */

import type { GroundView, UnitDetail, WorldDiff, WorldView } from "./types.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWorld(value: unknown): value is WorldView {
  return isObject(value) && typeof value["subtick"] === "number" && Array.isArray(value["units"]) && Array.isArray(value["regions"]);
}

function isGroundReply(value: unknown): value is { readonly ground: readonly GroundView[] } {
  return isObject(value) && Array.isArray(value["ground"]);
}

function isUnitDetail(value: unknown): value is UnitDetail {
  return isObject(value) && typeof value["unitId"] === "string" && Array.isArray(value["timeline"]);
}

function isDiff(value: unknown): value is WorldDiff {
  return isObject(value) && value["type"] === "WORLD_DIFF" && typeof value["subtick"] === "number";
}

async function readJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const parsed: unknown = await res.json();
    return parsed;
  } catch {
    return null;
  }
}

/** `null` when the world cannot be reached: the page then says so. */
export async function fetchWorld(): Promise<WorldView | null> {
  const world = await readJson("/cdn/world.json");
  return isWorld(world) ? world : null;
}

export async function fetchGround(region: string): Promise<readonly GroundView[] | null> {
  const reply = await readJson(`/cdn/ground/${region}.json`);
  return isGroundReply(reply) ? reply.ground : null;
}

export async function fetchUnitDetail(unitId: string): Promise<UnitDetail | null> {
  const detail = await readJson(`/cdn/units/${unitId}.json`);
  return isUnitDetail(detail) ? detail : null;
}

/** Test controls of a world on this machine; the server refuses them anywhere else. */
export async function postDevWorld(action: "advance" | "event", body: object): Promise<boolean> {
  const res = await fetch(`/api/dev/world/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return res?.ok === true;
}

export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: (() => void) | null;
  close(): void;
}

export type StreamStatus = "connecting" | "live" | "offline";

export interface StreamOptions {
  /** Built anew for every attempt, since it says how much the page already knows. */
  readonly url: () => string;
  readonly onDiff: (diff: WorldDiff) => void;
  readonly onStatus: (status: StreamStatus) => void;
  readonly openSocket?: (url: string) => SocketLike;
  readonly random?: () => number;
}

/** Doubles from 1 s to 60 s. The spread keeps viewers from all coming back in the same second. */
export function backoffMs(attempt: number, random: number): number {
  return Math.min(60_000, 1000 * 2 ** attempt) * (0.6 + 0.8 * random);
}

function openBrowserSocket(url: string): SocketLike {
  const ws = new WebSocket(url);
  const socket: SocketLike = { onopen: null, onmessage: null, onclose: null, close: () => ws.close() };
  ws.addEventListener("open", () => socket.onopen?.());
  ws.addEventListener("message", (e) => socket.onmessage?.({ data: e.data }));
  ws.addEventListener("close", () => socket.onclose?.());
  return socket;
}

export class WorldStream {
  private readonly opts: StreamOptions;
  private socket: SocketLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;

  constructor(opts: StreamOptions) {
    this.opts = opts;
  }

  start(): void {
    if (this.socket || this.timer !== null) return;
    this.opts.onStatus("connecting");
    const socket = (this.opts.openSocket ?? openBrowserSocket)(this.opts.url());
    this.socket = socket;
    socket.onopen = () => { this.opts.onStatus("live"); };
    socket.onmessage = ({ data }) => { this.receive(data); };
    socket.onclose = () => { if (this.socket === socket) this.retry(); };
  }

  stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private receive(data: unknown): void {
    if (typeof data !== "string") return;
    try {
      const message: unknown = JSON.parse(data);
      if (!isDiff(message)) return;
      this.attempt = 0;
      this.opts.onDiff(message);
    } catch {
      // A damaged frame is made good by the next one.
    }
  }

  private retry(): void {
    this.socket = null;
    this.opts.onStatus("offline");
    this.timer = setTimeout(() => { this.timer = null; this.start(); }, backoffMs(this.attempt, (this.opts.random ?? Math.random)()));
    this.attempt += 1;
  }
}
