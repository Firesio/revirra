/** Takes an idle viewer from one story to the next. Any touch of the map ends it. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickStory, type Story, storyByKey } from "../director.js";
import type { WorldView } from "../types.js";

const OPENING_MS = 2500;
/** After a panel closes, before the camera sets off again by itself. */
const RESUME_MS = 8000;
const STAY_MS = 25_000;
/** Then it rests, so a forgotten tab does not load the whole planet. */
const MAX_STOPS = 14;
const REMEMBERED = 12;

export interface Tour {
  readonly touring: boolean;
  readonly story: Story | null;
  readonly start: () => void;
  readonly stop: () => void;
  readonly next: () => void;
}

/** A pod that lands while it is being watched is watched on from close by, and the other way round. */
function useSteadyView(story: Story | null, onVisit: (story: Story) => void): void {
  const visit = useRef(onVisit);
  visit.current = onVisit;
  const shownFrom = useRef<{ readonly key: string; readonly distKm: number | undefined } | null>(null);
  useEffect(() => {
    const before = shownFrom.current;
    shownFrom.current = story ? { key: story.key, distKm: story.distKm } : null;
    if (story && before?.key === story.key && before.distKm !== story.distKm) visit.current(story);
  }, [story]);
}

export function useTour(ready: boolean, world: WorldView, ownedIds: readonly string[], onVisit: (story: Story) => void): Tour {
  const [touring, setTouring] = useState(true);
  const [key, setKey] = useState<string | null>(null);
  const seen = useRef<readonly string[]>([]);
  const stops = useRef(0);
  const wait = useRef(OPENING_MS);
  const latest = useRef({ world, ownedIds, onVisit });
  latest.current = { world, ownedIds, onVisit };
  const next = useCallback((): void => {
    const now = latest.current;
    const story = pickStory(now.world, seen.current, now.ownedIds);
    if (!story) return;
    seen.current = [...seen.current.filter((k) => k !== story.key), story.key].slice(-REMEMBERED);
    setKey(story.key);
    now.onVisit(story);
  }, []);
  useEffect(() => {
    if (!ready || !touring) return undefined;
    stops.current = 0;
    const visit = (): void => {
      if (document.hidden) return;
      stops.current += 1;
      if (stops.current > MAX_STOPS) setTouring(false); else next();
    };
    const opening = window.setTimeout(visit, wait.current);
    wait.current = RESUME_MS;
    const timer = window.setInterval(visit, STAY_MS);
    return () => { window.clearTimeout(opening); window.clearInterval(timer); };
  }, [ready, touring, next]);
  const story = useMemo(() => (key ? storyByKey(world, key) : null), [world, key]);
  useSteadyView(touring ? story : null, onVisit);
  const start = useCallback((): void => { wait.current = 0; setTouring(true); }, []);
  const stop = useCallback((): void => { setTouring(false); }, []);
  return { touring, story, start, stop, next };
}
