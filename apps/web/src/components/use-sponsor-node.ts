import { useCallback, useEffect, useState } from "react";
import { fetchSponsorSession, type SponsorSession } from "../sponsor-client.js";

const KNOWN_KEY = "revirra.signedIn";

/** Remembers that this browser signs in, so plain visitors never cost a request to find out. */
export function rememberSignIn(signedIn: boolean): void {
  try {
    if (signedIn) window.localStorage.setItem(KNOWN_KEY, "1"); else window.localStorage.removeItem(KNOWN_KEY);
  } catch { /* Private browsing: the session is looked up when the dialog opens. */ }
}

function isKnown(): boolean {
  try { return window.localStorage.getItem(KNOWN_KEY) === "1"; } catch { return false; }
}

/** `askNow` when the viewer just came back from signing in. */
export function useSponsorNode(askNow: boolean): { readonly session: SponsorSession; readonly refresh: () => Promise<void> } {
  const [session, setSession] = useState<SponsorSession>(() => ({ status: isKnown() || askNow ? "loading" : "anonymous" }));
  const refresh = useCallback(async (): Promise<void> => {
    const next = await fetchSponsorSession();
    if (next.status !== "unavailable") rememberSignIn(next.status === "ready");
    setSession(next);
  }, []);
  useEffect(() => { if (isKnown() || askNow) void refresh(); }, [refresh, askNow]);
  return { session, refresh };
}
