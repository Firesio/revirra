/** Reads the public world: one cached snapshot, then a live stream of changes, and details on demand. */

import { groundRegionSchema, structureDetailSchema, taleDetailSchema, unitDetailSchema, worldDiffSchema, worldSchema, type DevAdvance, type DevEvent } from "@revirra/contract";
import ReconnectingWebSocket, { type Options } from "partysocket/ws";
import * as z from "zod/mini";
import type { GroundView, StructureDetail, TaleDetail, UnitDetail, WorldDiff, WorldView } from "./types.js";

/** The reply as its schema describes it, or `null` when it cannot be had or is something else. */
async function read<T>(url: string, schema: z.ZodMiniType<T>): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const parsed = z.safeParse(schema, await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** `null` when the world cannot be reached: the page then says so. */
export function fetchWorld(): Promise<WorldView | null> {
  return read("/cdn/world.json", worldSchema);
}

export async function fetchGround(region: string): Promise<readonly GroundView[] | null> {
  return (await read(`/cdn/ground/${region}.json`, groundRegionSchema))?.ground ?? null;
}

export function fetchUnitDetail(unitId: string): Promise<UnitDetail | null> {
  return read(`/cdn/units/${unitId}.json`, unitDetailSchema);
}

export function fetchStructureDetail(structureId: string): Promise<StructureDetail | null> {
  return read(`/cdn/structures/${structureId}.json`, structureDetailSchema);
}

/** `null` as well for a story nobody remembers any more. */
export function fetchTale(id: string): Promise<TaleDetail | null> {
  return read(`/cdn/stories/${id}.json`, taleDetailSchema);
}

/** Test controls of a world on this machine; the server refuses them anywhere else. */
export async function postDevWorld(...[action, body]: ["advance", DevAdvance] | ["event", DevEvent]): Promise<boolean> {
  const res = await fetch(`/api/dev/world/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return res?.ok === true;
}

export type StreamStatus = "connecting" | "live" | "offline";

export interface StreamOptions {
  /** Built anew for every attempt, since it says how much the page already knows. */
  readonly url: () => string;
  readonly onDiff: (diff: WorldDiff) => void;
  readonly onStatus: (status: StreamStatus) => void;
  /** Another socket class than the browser's, for tests. */
  readonly WebSocket?: Options["WebSocket"];
  readonly random?: () => number;
}

/**
 * Doubles from about 1 s to about 60 s. Each page draws its own spread, so viewers do not all
 * come back in the same second.
 */
export function reconnectDelays(random: number): { readonly minReconnectionDelay: number; readonly maxReconnectionDelay: number; readonly reconnectionDelayGrowFactor: number } {
  const spread = 0.6 + 0.8 * random;
  return { minReconnectionDelay: 1000 * spread, maxReconnectionDelay: 60_000 * spread, reconnectionDelayGrowFactor: 2 };
}

const CONNECT_TIMEOUT_MS = 10_000;

export class WorldStream {
  private readonly opts: StreamOptions;
  private socket: ReconnectingWebSocket | null = null;

  constructor(opts: StreamOptions) {
    this.opts = opts;
  }

  start(): void {
    if (this.socket) return;
    this.opts.onStatus("connecting");
    const nextUrl = (): string => { this.opts.onStatus("connecting"); return this.opts.url(); };
    const socket = new ReconnectingWebSocket(nextUrl, undefined, {
      ...reconnectDelays((this.opts.random ?? Math.random)()),
      connectionTimeout: CONNECT_TIMEOUT_MS,
      ...(this.opts.WebSocket ? { WebSocket: this.opts.WebSocket } : {}),
    });
    this.socket = socket;
    socket.onopen = () => { this.opts.onStatus("live"); };
    socket.onmessage = ({ data }) => { this.receive(data); };
    socket.onclose = () => { if (this.socket === socket) this.opts.onStatus("offline"); };
  }

  /** Closes for good: nothing reconnects until `start` is called again. */
  stop(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private receive(data: unknown): void {
    if (typeof data !== "string") return;
    try {
      const message = z.safeParse(worldDiffSchema, JSON.parse(data));
      if (message.success) this.opts.onDiff(message.data);
    } catch {
      // A damaged frame is made good by the next one.
    }
  }
}
