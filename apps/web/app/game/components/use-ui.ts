/** What is open, picked and switched on. The world itself lives in `use-world.ts`. */

import { useCallback, useMemo, useState } from "react";
import type { LatLon } from "../geo.js";
import type { Selection } from "../scene.js";
import type { ChronicleTab, JoinTab, LinkState } from "../url-state.js";
import { LAND_NEAR_OTHERS, type LandingChoice } from "./landing.js";
import { type GoTo, useLink } from "./use-link.js";
import { useViewSettings } from "./view-settings.js";

export type Picking = "none" | "landing" | "ping";

/** Signing in leaves the page. The address brings the viewer back to the form they came from. */
export const RETURN_TO_FORM = "/play?join=deploy";

const INTRO_KEY = "revirra.introSeen";
const CLOSED = { robot: null, cell: null } as const;

/** The card a robot's words and thoughts were drawn on, and whose they are. */
export interface ShareCard {
  readonly image: string;
  readonly robot: string | null;
}

function useIntro() {
  const [showIntro, setShowIntro] = useState(() => { try { return window.localStorage.getItem(INTRO_KEY) !== "1"; } catch { return true; } });
  const closeIntro = useCallback((): void => {
    setShowIntro(false);
    try { window.localStorage.setItem(INTRO_KEY, "1"); } catch { /* Private browsing: it is told again next time. */ }
  }, []);
  return { showIntro, openIntro: useCallback((): void => { setShowIntro(true); }, []), closeIntro };
}

function useSelection({ robot, cell }: LinkState): Selection {
  const lat = cell?.lat; const lon = cell?.lon;
  return useMemo<Selection>(() => {
    if (robot) return { kind: "unit", unitId: robot };
    return lat === undefined || lon === undefined ? { kind: "none" } : { kind: "ground", at: { lat, lon } };
  }, [robot, lat, lon]);
}

/** The parts of the address the page changes. */
function panelsOf(link: LinkState, go: GoTo) {
  const hasSelection = link.robot !== null || link.cell !== null;
  return {
    selectUnit: (unitId: string): void => { go({ robot: unitId, cell: null, join: null }); },
    selectGround: (at: LatLon): void => { go({ robot: null, cell: at }); },
    clearSelection: (): void => { go(CLOSED); },
    toggleChronicle: (): void => { go({ ...CLOSED, chronicle: hasSelection || !link.chronicle ? link.chronicle ?? "stories" : null }); },
    setChronicleTab: (chronicle: ChronicleTab | null): void => { go({ chronicle }); },
    closePanels: (): void => { go({ ...CLOSED, chronicle: null }); },
    setJoinTab: (join: JoinTab | null): void => { go({ join }); },
    /** After a landing nothing stays open, and back does not return to the sent form. */
    closeAll: (): void => { go({ ...CLOSED, chronicle: null, join: null }, true); },
  };
}

export function useUi() {
  const { link, go } = useLink();
  const [shareCard, setShareCard] = useState<ShareCard | null>(null);
  const [picking, setPicking] = useState<Picking>("none");
  const [marker, setMarker] = useState<LatLon | null>(null);
  const [landing, setLanding] = useState<LandingChoice>(LAND_NEAR_OTHERS);
  const { settings, change } = useViewSettings();
  const intro = useIntro();
  const selection = useSelection(link);
  const panels = panelsOf(link, go);
  const stopPicking = (): void => { setPicking("none"); setMarker(null); };
  /** Esc closes what lies on top: picking, then the open panel. Dialogs and popovers close themselves. */
  const dismiss = (): void => {
    if (picking !== "none") stopPicking();
    else if (selection.kind !== "none") panels.clearSelection();
    else panels.setChronicleTab(null);
  };
  return {
    ...intro, ...panels, selection, chronicleTab: link.chronicle, joinTab: link.join, shareCard, setShareCard, picking, setPicking, marker, setMarker, stopPicking, landing, setLanding,
    settings, changeSettings: change, dismiss, hasPanel: selection.kind !== "none" || link.chronicle !== null,
  };
}

export type Ui = ReturnType<typeof useUi>;
