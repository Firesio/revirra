/** The world on this page: loads it once, keeps it live, and fetches ground only where somebody looks. */

import { useCallback, useEffect, useRef, useState } from "react";
import { type Camera, makeView } from "../camera.js";
import { NO_NAMES, type Names, parseNames } from "../place-names.js";
import type { StructureDetail, UnitDetail, UnitView, WorldView } from "../types.js";
import { fetchGround, fetchStructureDetail, fetchUnitDetail, fetchWorld, type StreamStatus, WorldStream } from "../world-client.js";
import { applyDiff, EMPTY_WORLD, type GroundMap, mergeGround, regionsToLoad } from "../world-state.js";

export type Phase = "loading" | "ready" | "unreachable";

export interface LiveWorld {
  readonly world: WorldView;
  readonly receivedAtMs: number;
}

/** A hidden tab lets go of its connection after this, and starts from a new snapshot after the longer one. */
const LET_GO_MS = 60_000;
const START_OVER_MS = 5 * 60_000;
const GROUND_DIST_KM = 1200;

function socketUrl(since: number): string {
  const { protocol, host } = window.location;
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}/ws/spectator?since=${String(since)}`;
}

/** Keeps the stream only while the tab is seen. */
function followWhileVisible(stream: WorldStream, startOver: () => Promise<void>): () => void {
  let timer = 0; let hiddenAt = 0;
  const onChange = (): void => {
    window.clearTimeout(timer);
    if (document.hidden) { hiddenAt = Date.now(); timer = window.setTimeout(() => { stream.stop(); }, LET_GO_MS); return; }
    if (Date.now() - hiddenAt < LET_GO_MS) return;
    void (Date.now() - hiddenAt > START_OVER_MS ? startOver() : Promise.resolve()).then(() => { stream.start(); });
  };
  document.addEventListener("visibilitychange", onChange);
  return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", onChange); };
}

function useNames(ready: boolean): Names {
  const [names, setNames] = useState<Names>(NO_NAMES);
  useEffect(() => {
    if (!ready) return undefined;
    // The globe comes first; names can follow a moment later.
    const timer = window.setTimeout(() => {
      void fetch("/earth/v1/names.web.json").then(async (res) => { const raw: unknown = await res.json(); setNames(parseNames(raw)); }).catch(() => undefined);
    }, 900);
    return () => { window.clearTimeout(timer); };
  }, [ready]);
  return names;
}

function useGround(live: LiveWorld) {
  const [ground, setGround] = useState<GroundMap>(() => new Map());
  const asked = useRef(new Set<string>());
  const regions = useRef(live.world.regions);
  regions.current = live.world.regions;
  const lookAt = useCallback((camera: Camera): void => {
    if (camera.distKm > GROUND_DIST_KM) return;
    const view = makeView(camera, window.innerWidth, window.innerHeight);
    for (const id of regionsToLoad(regions.current, camera, view.kmPerPx * Math.max(view.width, view.height), asked.current)) {
      asked.current.add(id);
      void fetchGround(id).then((cells) => { if (cells) setGround((known) => mergeGround(known, cells)); else asked.current.delete(id); });
    }
  }, []);
  const forget = useCallback((): void => { asked.current.clear(); }, []);
  return { ground, setGround, lookAt, forget };
}

export function useWorld() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [live, setLive] = useState<LiveWorld>({ world: EMPTY_WORLD, receivedAtMs: 0 });
  const [streamStatus, setStreamStatus] = useState<StreamStatus>("connecting");
  const latest = useRef(live); latest.current = live;
  const loadedAt = useRef(0);
  const { ground, setGround, lookAt, forget } = useGround(live);
  const reload = useCallback(async (): Promise<void> => {
    const world = await fetchWorld();
    if (!world) { setPhase((was) => (was === "ready" ? was : "unreachable")); return; }
    loadedAt.current = Date.now();
    forget();
    setLive((was) => ({ world: world.subtick >= was.world.subtick ? world : { ...was.world, regions: world.regions, chronicle: world.chronicle, compacts: world.compacts, nodeMilestones: world.nodeMilestones }, receivedAtMs: world.subtick > was.world.subtick ? performance.now() : was.receivedAtMs }));
    setPhase("ready");
  }, [forget]);
  useEffect(() => {
    const stream = new WorldStream({
      url: () => socketUrl(latest.current.world.subtick), onStatus: setStreamStatus,
      onDiff: (diff) => {
        setLive((was) => ({ world: applyDiff(was.world, diff), receivedAtMs: diff.subtick > was.world.subtick ? performance.now() : was.receivedAtMs }));
        setGround((known) => mergeGround(known, diff.ground));
      },
    });
    let active = true;
    void reload().then(() => { if (active) stream.start(); });
    const unfollow = followWhileVisible(stream, reload);
    return () => { active = false; unfollow(); stream.stop(); };
  }, [reload, setGround]);
  /** The figures of the chronicle are only in the snapshot, so it is read again when somebody opens it. */
  const refreshIfOld = useCallback((): void => { if (Date.now() - loadedAt.current > LET_GO_MS) void reload(); }, [reload]);
  return { phase, live, streamStatus, ground, lookAt, names: useNames(phase === "ready"), reload, refreshIfOld };
}

const DETAIL_PAUSE_MS = 20_000;

/** What is only read about the one thing somebody opened: again when there is news, but not more often than the cache changes. */
function useDetail<T>(id: string | undefined, news: string, read: (id: string) => Promise<T | null>): T | null {
  const [held, setHeld] = useState<{ readonly id: string; readonly detail: T } | null>(null);
  const readAt = useRef({ id: "", ms: 0 });
  useEffect(() => {
    if (!id) return undefined;
    const wait = readAt.current.id === id ? Math.max(0, readAt.current.ms + DETAIL_PAUSE_MS - Date.now()) : 0;
    const timer = window.setTimeout(() => {
      readAt.current = { id, ms: Date.now() };
      void read(id).then((detail) => { if (detail) setHeld({ id, detail }); });
    }, wait);
    return () => { window.clearTimeout(timer); };
  }, [id, news, read]);
  return held !== null && held.id === id ? held.detail : null;
}

/** The story of the robot somebody opened. */
export function useUnitDetail(unit: UnitView | undefined): UnitDetail | null {
  return useDetail(unit?.unitId, unit ? `${unit.latestThought ?? ""}|${unit.latestRadio ?? ""}|${unit.taskProgress?.tool ?? ""}` : "", fetchUnitDetail);
}

/** The gauges of the building somebody opened. They move with every step of the world; a hidden page gets no steps and reads nothing. */
export function useStructureDetail(structureId: string | undefined, subtick: number): StructureDetail | null {
  return useDetail(structureId, String(subtick), fetchStructureDetail);
}
