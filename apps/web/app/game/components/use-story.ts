/** Plays one story of the world: loads it, takes the camera from scene to scene, and remembers that it was seen. */

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Sight } from "../camera.js";
import type { SponsorSession } from "../sponsor-client.js";
import { openingTale, parseSeen, withSeen } from "../tale.js";
import type { TaleDetail, TaleView } from "../types.js";
import { fetchTale } from "../world-client.js";
import type { MapEngine } from "./map-engine.js";
import { isFree, type Ui } from "./use-ui.js";

const SEEN_KEY = "revirra.seenTales";
/** After the last scene the camera steps back, so the land around it can be seen. */
const STEP_BACK_KM = 900;

function readSeen(): readonly string[] {
  try { return parseSeen(window.localStorage.getItem(SEEN_KEY)); } catch { return []; }
}

export interface StoryPlay {
  readonly id: string | null;
  /** `null` while it is on the way. */
  readonly tale: TaleDetail | null;
  /** The link outlived the story. */
  readonly isGone: boolean;
  /** One more than the last scene is the end. */
  readonly at: number;
  readonly isPaused: boolean;
  readonly seen: readonly string[];
  readonly goTo: (at: number) => void;
  readonly setPaused: (isPaused: boolean) => void;
}

function useTale(id: string | null) {
  const [held, setHeld] = useState<{ readonly id: string; readonly tale: TaleDetail | null } | null>(null);
  useEffect(() => {
    if (id === null) return undefined;
    let isWanted = true;
    void fetchTale(id).then((tale) => { if (isWanted) setHeld({ id, tale: tale && tale.told.length > 0 ? tale : null }); });
    return () => { isWanted = false; };
  }, [id]);
  return held !== null && held.id === id ? held : null;
}

/** The scene stands above the words that tell it. */
const parkAboveWords = (): { readonly x: number; readonly y: number } => ({ x: 0, y: -window.innerHeight * (window.innerWidth > 900 ? 0.12 : 0.2) });

function sightOf({ told }: TaleDetail, at: number): Sight | undefined {
  const scene = told[at]; const last = told.at(-1);
  if (scene) return { lat: scene.lat, lon: scene.lon };
  return last && { lat: last.lat, lon: last.lon, distKm: STEP_BACK_KM };
}

export function useStory(ui: Ui, engine: RefObject<MapEngine | null>, isReady: boolean): StoryPlay {
  const id = ui.storyId;
  const found = useTale(id);
  const [seen, setSeen] = useState(readSeen);
  const [play, setPlay] = useState<{ readonly id: string | null; readonly at: number; readonly isPaused: boolean }>({ id: null, at: 0, isPaused: false });
  const { at, isPaused } = play.id === id ? play : { at: 0, isPaused: false };
  const tale = found?.tale ?? null;
  const { setMarker } = ui;
  useEffect(() => {
    if (!tale) return;
    setSeen((before) => { const next = withSeen(before, tale.id); try { window.localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* Private browsing: it may be told again. */ } return next; });
  }, [tale]);
  useEffect(() => {
    const sight = tale && isReady ? sightOf(tale, at) : undefined;
    if (!sight) return undefined;
    engine.current?.flyTo(sight, parkAboveWords());
    setMarker(sight.distKm === undefined ? sight : null);
    return () => { setMarker(null); };
  }, [tale, at, isReady, engine, setMarker]);
  const goTo = useCallback((next: number): void => { setPlay((p) => ({ id, at: Math.max(0, next), isPaused: p.id === id && p.isPaused })); }, [id]);
  const setPaused = useCallback((next: boolean): void => { setPlay((p) => ({ id, at: p.id === id ? p.at : 0, isPaused: next })); }, [id]);
  return { id, tale, isGone: found !== null && found.tale === null, at, isPaused, seen, goTo, setPaused };
}

interface Arrival {
  readonly ui: Ui;
  readonly isReady: boolean;
  readonly session: SponsorSession;
  readonly tales: readonly TaleView[];
  readonly seen: readonly string[];
  /** Robots of their own, or some they follow, come first. */
  readonly hasCompany: boolean;
}

/** Whoever comes without a link, and has nobody here yet, begins with a whole story. */
export function useOpening({ ui, isReady, session, tales, seen, hasCompany }: Arrival): void {
  const isDecided = useRef(!isFree(ui));
  useEffect(() => {
    if (isDecided.current || !isReady || session.status === "loading") return;
    isDecided.current = true;
    const first = openingTale(tales, seen);
    if (first && !hasCompany && isFree(ui)) ui.openStory(first.id, true);
  }, [ui, isReady, session, tales, seen, hasCompany]);
}
