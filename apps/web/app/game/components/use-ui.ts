/** What is open, picked and switched on. The world itself lives in `use-world.ts`. */

import { useCallback, useState } from "react";
import type { LatLon } from "../geo.js";
import type { Selection } from "../scene.js";
import { LAND_NEAR_OTHERS, type LandingChoice } from "./landing.js";
import { useViewSettings } from "./view-settings.js";

export type Picking = "none" | "landing" | "ping";
export type JoinTab = "agent" | "deploy";

const NOTHING: Selection = { kind: "none" };
const TOAST_MS = 4500;

export function useToast() {
  const [toast, setToast] = useState<{ readonly text: string; readonly isError: boolean } | null>(null);
  const show = useCallback((text: string, isError = false): void => {
    setToast({ text, isError });
    window.setTimeout(() => { setToast((now) => (now?.text === text ? null : now)); }, TOAST_MS);
  }, []);
  return { toast, show };
}

/** Signing in leaves the page. The address brings the viewer back to the form they came from. */
export const RETURN_TO_FORM = "/play?join=deploy";

function takeReturnedTab(): JoinTab | null {
  if (new URLSearchParams(window.location.search).get("join") !== "deploy") return null;
  window.history.replaceState(window.history.state, "", window.location.pathname);
  return "deploy";
}

const INTRO_KEY = "revirra.introSeen";

function useIntro() {
  const [showIntro, setShowIntro] = useState(() => { try { return window.localStorage.getItem(INTRO_KEY) !== "1"; } catch { return true; } });
  const closeIntro = useCallback((): void => {
    setShowIntro(false);
    try { window.localStorage.setItem(INTRO_KEY, "1"); } catch { /* Private browsing: it is told again next time. */ }
  }, []);
  return { showIntro, openIntro: useCallback((): void => { setShowIntro(true); }, []), closeIntro };
}

export function useUi() {
  const [selection, select] = useState<Selection>(NOTHING);
  const [showChronicle, setShowChronicle] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [joinTab, setJoinTab] = useState<JoinTab | null>(takeReturnedTab);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking>("none");
  const [marker, setMarker] = useState<LatLon | null>(null);
  const [landing, setLanding] = useState<LandingChoice>(LAND_NEAR_OTHERS);
  const { settings, change } = useViewSettings();
  const intro = useIntro();
  const stopPicking = (): void => { setPicking("none"); setMarker(null); };
  const setSelection = (next: Selection): void => { setShowSettings(false); select(next); };
  const toggleChronicle = (): void => {
    setShowChronicle(selection.kind !== "none" || !showChronicle);
    setSelection(NOTHING);
  };
  const closePanels = (): void => { setSelection(NOTHING); setShowChronicle(false); };
  /** Esc closes what lies on top: picking, then a dialog, then the settings, then the open panel. */
  const dismiss = (): void => {
    if (picking !== "none") stopPicking();
    else if (joinTab || shareUrl) { setJoinTab(null); setShareUrl(null); }
    else if (showSettings) setShowSettings(false);
    else if (selection.kind !== "none") setSelection(NOTHING);
    else setShowChronicle(false);
  };
  return {
    ...intro, selection, setSelection, clearSelection: () => { setSelection(NOTHING); }, showChronicle, setShowChronicle, toggleChronicle, closePanels,
    showSettings, setShowSettings, joinTab, setJoinTab, shareUrl, setShareUrl, picking, setPicking, marker, setMarker, stopPicking, landing, setLanding,
    settings, changeSettings: change, dismiss, hasPanel: selection.kind !== "none" || showChronicle,
  };
}

export type Ui = ReturnType<typeof useUi>;
