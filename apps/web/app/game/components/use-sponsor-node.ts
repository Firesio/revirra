import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSponsorSession, type SponsorSession } from "../sponsor-client.js";

const KNOWN_KEY = "revirra.signedIn";

/** Remembers that this browser signs in, so plain visitors never cost a request to find out. */
function rememberSignIn(signedIn: boolean): void {
  try {
    if (signedIn) window.localStorage.setItem(KNOWN_KEY, "1"); else window.localStorage.removeItem(KNOWN_KEY);
  } catch { /* Private browsing: the session is looked up when the dialog opens. */ }
}

function isKnown(): boolean {
  try { return window.localStorage.getItem(KNOWN_KEY) === "1"; } catch { return false; }
}

/** `askNow` while the join dialog is open: it shows who is signed in, also right after signing in. */
export function useSponsorNode(askNow: boolean): { readonly session: SponsorSession; readonly refresh: () => Promise<void> } {
  const [session, setSession] = useState<SponsorSession>(() => ({ status: isKnown() || askNow ? "loading" : "anonymous" }));
  const asked = useRef(false);
  const refresh = useCallback(async (): Promise<void> => {
    const next = await fetchSponsorSession();
    if (next.status !== "unavailable") rememberSignIn(next.status === "ready");
    setSession(next);
  }, []);
  useEffect(() => {
    if (!askNow && (asked.current || !isKnown())) return;
    asked.current = true;
    void refresh();
  }, [refresh, askNow]);
  return { session, refresh };
}
