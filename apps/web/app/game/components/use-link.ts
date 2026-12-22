/** The open robot, cell, panel and dialog live in the address: back, forward and shared links work. */

import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router";
import { formatLink, isSameView, type LinkState, parseLink } from "../url-state.js";

export type GoTo = (patch: Partial<LinkState>, replace?: boolean) => void;

export function useLink(): { readonly link: LinkState; readonly go: GoTo } {
  const [params, setParams] = useSearchParams();
  const link = useMemo(() => parseLink(params), [params]);
  const latest = useRef(link);
  latest.current = link;
  const set = useRef(setParams);
  set.current = setParams;
  const go = useCallback<GoTo>((patch, replace) => {
    const before = latest.current;
    const next = { ...before, ...patch };
    if (formatLink(next).toString() === formatLink(before).toString()) return;
    latest.current = next;
    void set.current(formatLink(next), { replace: replace ?? isSameView(before, next), preventScrollReset: true });
  }, []);
  return { link, go };
}
