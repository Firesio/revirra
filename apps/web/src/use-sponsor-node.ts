import { useCallback, useEffect, useState } from "react";
import { fetchSponsorSession, type SponsorSession } from "./sponsor-client.js";

export function useSponsorNode(): { readonly session: SponsorSession; readonly refresh: () => Promise<void> } {
  const [session, setSession] = useState<SponsorSession>({ status: "loading" });
  const refresh = useCallback(async (): Promise<void> => { setSession(await fetchSponsorSession()); }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { session, refresh };
}
