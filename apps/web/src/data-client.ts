import { createDemoBootstrap, createDemoChronicle, createDemoHighlights } from "./demo-sector.js";
import { fallbackPlanetOverview } from "./planet-data.js";
import type { ChronicleSnapshot, HighlightsSnapshot, MapHexCell, PlanetOverview, SectorBootstrap, SubtickDiff, UnitView } from "./types.js";

export type FetchJsonLike = (url: string) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;

export interface WebSocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  close(): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

const PRIVATE_FREQ_RE = /\bfreq-\d{2,4}\b/gi;

export function aliasPrivateRadio(text: string): string {
  const seen = new Map<string, string>();
  const labels = ["α", "β", "γ", "δ", "ε"];
  return text.replace(PRIVATE_FREQ_RE, (match) => {
    const key = match.toLowerCase();
    const existing = seen.get(key);
    if (existing !== undefined) return existing;
    const label = `[PRIVATE CH-${labels[seen.size % labels.length] ?? "α"}]`;
    seen.set(key, label);
    return label;
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBootstrap(value: unknown): value is SectorBootstrap {
  return isObject(value) && typeof value["sectorId"] === "string" && Array.isArray(value["cells"]) && Array.isArray(value["units"]);
}

function isHighlights(value: unknown): value is HighlightsSnapshot {
  return isObject(value) && typeof value["sectorId"] === "string" && Array.isArray(value["items"]);
}

function isChronicle(value: unknown): value is ChronicleSnapshot {
  return isObject(value) && typeof value["headline"] === "string" && Array.isArray(value["modelStandings"]);
}

function isPlanetOverview(value: unknown): value is PlanetOverview {
  return isObject(value) && Array.isArray(value["seedheads"]) && typeof value["biospherePct"] === "number";
}

export function isSubtickDiff(value: unknown): value is SubtickDiff {
  return isObject(value) && value["type"] === "SUBTICK_DIFF" && typeof value["subtick"] === "number";
}

export function unwrapSubtickDiff(value: unknown): SubtickDiff | null {
  if (isObject(value) && value["type"] === "SUBTICK_DIFF" && isSubtickDiff(value["diff"])) {
    return value["diff"];
  }
  return isSubtickDiff(value) ? value : null;
}

export async function fetchSectorSnapshots(
  cdnBaseUrl: string,
  sectorId: string,
  fetchFn: FetchJsonLike = (url) => fetch(url, { cache: "no-store" }),
): Promise<{ readonly bootstrap: SectorBootstrap; readonly highlights: HighlightsSnapshot; readonly chronicle: ChronicleSnapshot; readonly usedDemoFallback: boolean }> {
  const base = `${cdnBaseUrl.replace(/\/$/, "")}/${sectorId}`;
  try {
    const [bRes, hRes, cRes] = await Promise.all([
      fetchFn(`${base}/bootstrap.json`),
      fetchFn(`${base}/highlights.json`),
      fetchFn(`${base}/chronicle.json`),
    ]);
    if (!bRes.ok || !hRes.ok || !cRes.ok) throw new Error("Non-OK CDN response");
    const [bJson, hJson, cJson] = await Promise.all([bRes.json(), hRes.json(), cRes.json()]);
    if (!isBootstrap(bJson) || !isHighlights(hJson) || !isChronicle(cJson)) throw new Error("Invalid snapshot shape");
    return { bootstrap: bJson, highlights: hJson, chronicle: cJson, usedDemoFallback: false };
  } catch {
    return { bootstrap: createDemoBootstrap(), highlights: createDemoHighlights(), chronicle: createDemoChronicle(), usedDemoFallback: true };
  }
}

export async function fetchPlanetOverview(sector?: SectorBootstrap): Promise<PlanetOverview> {
  try {
    const res = await fetch("/cdn/planet.json", { cache: "no-store" });
    if (!res.ok) return fallbackPlanetOverview(sector);
    const json: unknown = await res.json();
    return isPlanetOverview(json) ? json : fallbackPlanetOverview(sector);
  } catch {
    return fallbackPlanetOverview(sector);
  }
}

async function postJson(url: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const parsed: unknown = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: isObject(parsed) ? parsed : {} };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

export function postSponsorDirective(sectorId: string, unitId: string, text: string) {
  return postJson("/api/sponsor/directive", { sector_id: sectorId, payload: { unit_id: unitId, text, light_delay_min: 1 } });
}

export function postSponsorPing(sectorId: string, targetH3: string, unitId: string, note: string) {
  return postJson("/api/sponsor/ping", { sector_id: sectorId, payload: { unit_id: unitId, target_h3: targetH3, note } });
}

export interface DeployResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly unitId?: string;
  readonly callsign?: string;
  readonly token?: string;
  readonly mcpUrl?: string;
  readonly wsUrl?: string;
}

export async function postSponsorDeploy(
  sectorId: string,
  payload: { loadout: string; rank0: string; rank1: string; callsign?: string; hosting_mode?: "mcp" | "house"; mcp_mode?: "multi_core" | "unified_detachment" },
): Promise<DeployResponse> {
  const res = await postJson("/api/sponsor/deploy", { sector_id: sectorId, payload });
  return {
    ok: res.ok,
    status: res.status,
    ...(typeof res.data["unit_id"] === "string" ? { unitId: res.data["unit_id"] } : {}),
    ...(typeof res.data["callsign"] === "string" ? { callsign: res.data["callsign"] } : {}),
    ...(typeof res.data["token"] === "string" ? { token: res.data["token"] } : {}),
    ...(typeof res.data["mcp_url"] === "string" ? { mcpUrl: res.data["mcp_url"] } : {}),
    ...(typeof res.data["ws_url"] === "string" ? { wsUrl: res.data["ws_url"] } : {}),
  };
}

export function postDevAdvance(count: number) {
  return postJson("/api/dev/sector/advance", { count });
}

export function postDevEvent(payload: Record<string, unknown>) {
  return postJson("/api/dev/sector/event", payload);
}

export function postDevSandbox(payload: { players: number; agents_per_player: number; hosting_mode: "house" | "mcp" | "link" }) {
  return postJson("/api/dev/sector/sandbox", payload);
}

export function postDevSandboxSpawn(payload: { sponsor_id: string; loadout: string; hosting_mode: "house" | "mcp" | "link"; callsign?: string }) {
  return postJson("/api/dev/sector/sandbox/spawn", payload);
}

function patchCells(cells: readonly MapHexCell[], patches: readonly Partial<MapHexCell>[] | undefined): readonly MapHexCell[] {
  if (!patches || patches.length === 0) return cells;
  const byH3 = new Map<string, Partial<MapHexCell>>();
  for (const patch of patches) if (typeof patch.h3Index === "string") byH3.set(patch.h3Index, patch);
  return cells.map((cell) => {
    const patch = byH3.get(cell.h3Index);
    return patch ? { ...cell, ...patch } : cell;
  });
}

function patchUnits(units: readonly UnitView[], patches: readonly (Partial<UnitView> & { readonly unitId: string })[] | undefined): readonly UnitView[] {
  if (!patches || patches.length === 0) return units;
  const byId = new Map<string, Partial<UnitView>>();
  for (const patch of patches) byId.set(patch.unitId, patch);
  return units.map((unit) => {
    const patch = byId.get(unit.unitId);
    if (!patch) return unit;
    const sanitizedChannel = patch.latestRadioChannel !== undefined ? aliasPrivateRadio(patch.latestRadioChannel) : unit.latestRadioChannel;
    const sanitizedRadio = patch.latestRadio !== undefined ? aliasPrivateRadio(patch.latestRadio) : unit.latestRadio;
    const clearTaskProgress = patch.activeTask === "idle" && patch.taskProgress === undefined;
    return { ...unit, ...patch, ...(clearTaskProgress ? { taskProgress: undefined } : {}), latestRadio: sanitizedRadio, latestRadioChannel: sanitizedChannel };
  });
}

export function applySubtickDiff(state: SectorBootstrap, diff: SubtickDiff): SectorBootstrap {
  if (diff.subtick < state.subtick) return state;
  const cells = patchCells(state.cells, diff.cellPatches);
  const units = patchUnits(state.units, diff.unitPatches);
  const revivedGreenHexes = cells.filter((c) => c.soilHealth >= 0.65 && c.biomass >= 0.5 && c.airPurity >= 0.55).length;
  const merged = diff.newTicker && diff.newTicker.length > 0 ? [...diff.newTicker, ...state.ticker] : state.ticker;
  const seen = new Set<string>();
  const ticker = merged.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, 12);
  return {
    ...state, subtick: diff.subtick, epochIso: diff.epochIso ?? state.epochIso, dayPhase: diff.dayPhase ?? state.dayPhase,
    weather: diff.weather ?? state.weather, windDeg: diff.windDeg ?? state.windDeg, windSpeedMs: diff.windSpeedMs ?? state.windSpeedMs,
    revivedGreenHexes, cells, units, ticker,
  };
}

export interface SpectatorStreamOptions {
  readonly wsUrl: string;
  readonly onDiff: (diff: SubtickDiff) => void;
  readonly onStatus?: (status: "connecting" | "live" | "offline") => void;
  readonly wsFactory?: WebSocketFactory;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export function computeBackoffMs(attempt: number, baseMs = 500, maxMs = 15_000): number {
  return Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
}

function createBrowserWebSocket(url: string): WebSocketLike {
  const nativeWs = new WebSocket(url);
  const adapter: WebSocketLike = { onopen: null, onmessage: null, onclose: null, onerror: null, close: () => nativeWs.close() };
  nativeWs.addEventListener("open", () => adapter.onopen?.());
  nativeWs.addEventListener("message", (ev) => adapter.onmessage?.({ data: ev.data }));
  nativeWs.addEventListener("close", () => adapter.onclose?.());
  nativeWs.addEventListener("error", () => adapter.onerror?.());
  return adapter;
}

export class SpectatorDiffStream {
  private readonly opts: SpectatorStreamOptions;
  private readonly wsFactory: WebSocketFactory;
  private readonly setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimer: (handle: ReturnType<typeof setTimeout>) => void;
  private socket: WebSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private stopped = false;

  public constructor(opts: SpectatorStreamOptions) {
    this.opts = opts;
    this.wsFactory = opts.wsFactory ?? createBrowserWebSocket;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h));
  }

  public start(): void {
    this.stopped = false;
    this.connect();
  }

  public stop(): void {
    this.stopped = true;
    if (this.reconnectTimer !== null) {
      this.clearTimer(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
    this.opts.onStatus?.("offline");
  }

  private connect(): void {
    if (this.stopped) return;
    this.opts.onStatus?.("connecting");
    const ws = this.wsFactory(this.opts.wsUrl);
    this.socket = ws;
    ws.onopen = () => { this.attempt = 0; this.opts.onStatus?.("live"); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      try {
        const diff = unwrapSubtickDiff(JSON.parse(ev.data));
        if (diff) this.opts.onDiff(diff);
      } catch {
        // ignore malformed frames
      }
    };
    ws.onclose = () => { this.opts.onStatus?.("offline"); this.scheduleReconnect(); };
    ws.onerror = () => { ws.close(); };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    const delay = computeBackoffMs(this.attempt, this.opts.baseBackoffMs ?? 500, this.opts.maxBackoffMs ?? 15_000);
    this.attempt += 1;
    this.reconnectTimer = this.setTimer(() => { this.reconnectTimer = null; this.connect(); }, delay);
  }
}
