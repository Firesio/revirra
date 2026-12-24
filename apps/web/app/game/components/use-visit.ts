/** Remembers in this browser when somebody last looked, and says when they are back. */

import { useCallback, useEffect, useRef, useState } from "react";
import { isBack, nextVisit, parseVisit, type Visit } from "../visits.js";

const STAMP_MS = 60_000;

export function readVisit(key: string): Visit | null {
  try { return parseVisit(window.localStorage.getItem(key)); } catch { return null; }
}

function saveVisit(key: string, visit: Visit): void {
  try { window.localStorage.setItem(key, JSON.stringify(visit)); } catch { /* Private browsing: every visit is the first. */ }
}

interface Visitor {
  readonly storageKey: string;
  /** Whose visit it is; nothing is remembered while that is not known. */
  readonly who: string | undefined;
  /** The world is on the screen. */
  readonly isReady: boolean;
  readonly epochMin: number;
  /** On opening the page, and on turning back to it after a long time. */
  readonly onArrive: (visit: Visit, isReturn: boolean) => void;
}

export function useVisit(visitor: Visitor): Visit | null {
  const { storageKey, who, isReady } = visitor;
  const [visit, setVisit] = useState<Visit | null>(null);
  const latest = useRef(visitor); latest.current = visitor;
  const arrive = useCallback((name: string): void => {
    const stored = readVisit(storageKey); const nowMs = Date.now();
    const next = nextVisit(stored, name, latest.current.epochMin, nowMs);
    saveVisit(storageKey, next); setVisit(next);
    latest.current.onArrive(next, isBack(stored, name, nowMs));
  }, [storageKey]);
  useEffect(() => {
    if (who === undefined || !isReady) return undefined;
    const stamp = (): void => { const stored = readVisit(storageKey); if (stored?.nodeId === who) saveVisit(storageKey, { ...stored, seenMin: latest.current.epochMin, seenMs: Date.now() }); };
    const onTurn = (): void => { if (document.hidden) stamp(); else if (isBack(readVisit(storageKey), who, Date.now())) arrive(who); };
    arrive(who);
    const timer = window.setInterval(() => { if (!document.hidden) stamp(); }, STAMP_MS);
    document.addEventListener("visibilitychange", onTurn);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onTurn); };
  }, [storageKey, who, isReady, arrive]);
  return visit;
}
