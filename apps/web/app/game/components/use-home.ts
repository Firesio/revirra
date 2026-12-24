/** The owner's own node on coming back: when they were last here, what is told since, and when the screen opens by itself. */

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchHome } from "../sponsor-client.js";
import type { HomeView } from "../types.js";
import { isBack, nextVisit, parseVisit, type Visit } from "../visits.js";
import type { Ui } from "./use-ui.js";

const STORAGE_KEY = "revirra.lastSeen";
const STAMP_MS = 60_000;
/** Opened again later than this, the home is asked for again. */
const STALE_MS = 30_000;

function readVisit(): Visit | null {
  try { return parseVisit(window.localStorage.getItem(STORAGE_KEY)); } catch { return null; }
}

function saveVisit(visit: Visit): void {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(visit)); } catch { /* Private browsing: every visit is the first. */ }
}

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

/** Nothing the viewer has opened, or came for by a link, is ever covered. */
function isFree({ isHomeOpen, hasPanel, joinTab, picking, shareCard }: Ui): boolean {
  return !isHomeOpen && !hasPanel && joinTab === null && picking === "none" && shareCard === null;
}

export function useHome(seen: Seen): Home {
  const { nodeId, isReady } = seen;
  const { view, hasFailed, askedAtMs, load } = useHomeView();
  const [visit, setVisit] = useState<Visit | null>(null);
  const latest = useRef(seen); latest.current = seen;
  const arrive = useCallback(async (owner: string): Promise<void> => {
    const stored = readVisit(); const nowMs = Date.now();
    const next = nextVisit(stored, owner, latest.current.epochMin, nowMs);
    saveVisit(next); setVisit(next);
    const found = await load(next.sinceMin);
    if (isBack(stored, owner, nowMs) && isWorthOpening(found) && isFree(latest.current.ui)) latest.current.ui.openHome();
  }, [load]);
  useEffect(() => {
    if (nodeId === undefined || !isReady) return undefined;
    const stamp = (): void => { const stored = readVisit(); if (stored?.nodeId === nodeId) saveVisit({ ...stored, seenMin: latest.current.epochMin, seenMs: Date.now() }); };
    const onTurn = (): void => { if (document.hidden) stamp(); else if (isBack(readVisit(), nodeId, Date.now())) void arrive(nodeId); };
    void arrive(nodeId);
    const timer = window.setInterval(() => { if (!document.hidden) stamp(); }, STAMP_MS);
    document.addEventListener("visibilitychange", onTurn);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onTurn); };
  }, [nodeId, isReady, arrive]);
  const since = visit?.sinceMin;
  const reload = useCallback(async (): Promise<void> => { await load(since); }, [load, since]);
  const isOpen = seen.ui.isHomeOpen && visit !== null;
  useEffect(() => { if (isOpen && Date.now() - askedAtMs.current > STALE_MS) void reload(); }, [isOpen, askedAtMs, reload]);
  return { view, hasFailed, awayMs: visit?.awayMs, hasNews: isWorthOpening(view), reload };
}
