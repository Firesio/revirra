/** The owner's own node on coming back: when they were last here, what is told since, and when the screen opens by itself. */

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchHome } from "../sponsor-client.js";
import type { HomeView } from "../types.js";
import { isFree, type Ui } from "./use-ui.js";
import { useVisit } from "./use-visit.js";

const STORAGE_KEY = "revirra.lastSeen";
/** Opened again later than this, the home is asked for again. */
const STALE_MS = 30_000;

export interface Home {
  readonly view: HomeView | null;
  readonly hasFailed: boolean;
  readonly awayMs: number | undefined;
  readonly hasNews: boolean;
  readonly reload: () => Promise<void>;
}

function useHomeView() {
  const [view, setView] = useState<HomeView | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const askedAtMs = useRef(0);
  const load = useCallback(async (since: number | undefined): Promise<HomeView | null> => {
    askedAtMs.current = Date.now();
    const found = await fetchHome(since);
    setHasFailed(found === null);
    if (found) setView(found);
    return found;
  }, []);
  return { view, hasFailed, askedAtMs, load };
}

const isWorthOpening = (view: HomeView | null): boolean => view !== null && (view.moments.length > 0 || view.buildings.length > 0);

interface Seen {
  readonly nodeId: string | undefined;
  /** The world is on the screen. */
  readonly isReady: boolean;
  readonly epochMin: number;
  readonly ui: Ui;
}

export function useHome({ nodeId, isReady, epochMin, ui }: Seen): Home {
  const { view, hasFailed, askedAtMs, load } = useHomeView();
  const latest = useRef(ui); latest.current = ui;
  const visit = useVisit({
    storageKey: STORAGE_KEY, who: nodeId, isReady, epochMin,
    onArrive: ({ sinceMin }, isReturn) => { void load(sinceMin).then((found) => { if (isReturn && isWorthOpening(found) && isFree(latest.current)) latest.current.openHome(); }); },
  });
  const since = visit?.sinceMin;
  const reload = useCallback(async (): Promise<void> => { await load(since); }, [load, since]);
  const isOpen = ui.isHomeOpen && visit !== null;
  useEffect(() => { if (isOpen && Date.now() - askedAtMs.current > STALE_MS) void reload(); }, [isOpen, askedAtMs, reload]);
  return { view, hasFailed, awayMs: visit?.awayMs, hasNews: isWorthOpening(view), reload };
}
