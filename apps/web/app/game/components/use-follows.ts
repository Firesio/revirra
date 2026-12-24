/** Whom this browser follows, and what became of them since somebody last looked. */

import { useCallback, useEffect, useRef, useState } from "react";
import { type Followed, type FollowNews, hasNews, newsOf, parseFollows, toggled } from "../follows.js";
import type { UnitView } from "../types.js";
import { isBack } from "../visits.js";
import { fetchUnitDetail } from "../world-client.js";
import { isFree, type Ui } from "./use-ui.js";
import { readVisit, useVisit } from "./use-visit.js";

const LIST_KEY = "revirra.follows";
const VISIT_KEY = "revirra.followsSeen";
/** The visits belong to the browser, not to a node. */
const FOLLOWER = "follower";

function readList(): readonly Followed[] {
  try { return parseFollows(window.localStorage.getItem(LIST_KEY)); } catch { return []; }
}

function saveList(list: readonly Followed[]): void {
  try { window.localStorage.setItem(LIST_KEY, JSON.stringify(list)); } catch { /* Private browsing: they are followed for this visit. */ }
}

/** Somebody who has company here is told about it before anything else. */
function comesBack(list: readonly Followed[]): boolean {
  const stored = readVisit(VISIT_KEY);
  return list.length > 0 && stored !== null && isBack(stored, FOLLOWER, Date.now());
}

export interface Follows {
  readonly list: readonly Followed[];
  readonly has: (unitId: string) => boolean;
  readonly toggle: (unit: Pick<UnitView, "unitId" | "callsign">) => void;
  /** `null` until it has been asked for. */
  readonly news: readonly FollowNews[] | null;
  readonly awayMs: number | undefined;
  readonly sinceMin: number | undefined;
  /** Whether this page was opened by somebody who had been away. */
  readonly isReturning: boolean;
}

export function useFollows(seen: { readonly isReady: boolean; readonly epochMin: number; readonly isOwner: boolean; readonly ui: Ui }): Follows {
  const [list, setList] = useState(readList);
  const [isReturning] = useState(() => comesBack(list));
  const [news, setNews] = useState<readonly FollowNews[] | null>(null);
  const latest = useRef({ ...seen, list }); latest.current = { ...seen, list };
  const load = useCallback(async (sinceMin: number | undefined): Promise<readonly FollowNews[]> => {
    const found = await Promise.all(latest.current.list.map(async (one) => newsOf(one, await fetchUnitDetail(one.unitId), sinceMin)));
    setNews(found);
    return found;
  }, []);
  const visit = useVisit({
    storageKey: VISIT_KEY, who: list.length > 0 ? FOLLOWER : undefined, isReady: seen.isReady, epochMin: seen.epochMin,
    onArrive: ({ sinceMin }, isReturn) => {
      if (!isReturn || sinceMin === undefined) return;
      void load(sinceMin).then((found) => { const { isOwner, ui } = latest.current; if (!isOwner && hasNews(found) && isFree(ui)) ui.openFollowing(); });
    },
  });
  const toggle = useCallback((unit: Pick<UnitView, "unitId" | "callsign">): void => { setList((before) => { const next = toggled(before, unit); saveList(next); return next; }); }, []);
  const since = visit?.sinceMin;
  const isOpen = seen.isReady && seen.ui.isFollowingOpen;
  useEffect(() => { if (isOpen) void load(since); }, [isOpen, load, since, list]);
  return {
    list, news, toggle, isReturning, awayMs: visit?.awayMs, sinceMin: since,
    has: (unitId) => list.some((f) => f.unitId === unitId),
  };
}
