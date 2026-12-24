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
const CLOSED = { robot: null, cell: null, building: null, home: false, following: false, story: null } as const;

/** A picture to send to somebody, with the link that goes along. */
export interface ShareCard {
  readonly image: string;
  readonly alt: string;
  readonly title: string;
  /** What the link leads to. */
  readonly linkLabel: string;
  readonly link: string;
  readonly fileName: string;
}

function useIntro() {
  const [showIntro, setShowIntro] = useState(() => { try { return window.localStorage.getItem(INTRO_KEY) !== "1"; } catch { return true; } });
  const closeIntro = useCallback((): void => {
    setShowIntro(false);
    try { window.localStorage.setItem(INTRO_KEY, "1"); } catch { /* Private browsing: it is told again next time. */ }
  }, []);
  return { showIntro, openIntro: useCallback((): void => { setShowIntro(true); }, []), closeIntro };
}

function useSelection({ robot, cell, building }: LinkState): Selection {
  const lat = cell?.lat; const lon = cell?.lon;
  return useMemo<Selection>(() => {
    if (robot) return { kind: "unit", unitId: robot };
    if (lat === undefined || lon === undefined) return { kind: "none" };
    return building ? { kind: "structure", structureId: building, at: { lat, lon } } : { kind: "ground", at: { lat, lon } };
  }, [robot, lat, lon, building]);
}

/** The parts of the address the page changes. */
function panelsOf(link: LinkState, go: GoTo) {
  const hasSelection = link.robot !== null || link.cell !== null;
  return {
    selectUnit: (unitId: string): void => { go({ ...CLOSED, robot: unitId, join: null }); },
    selectGround: (at: LatLon): void => { go({ ...CLOSED, cell: at }); },
    selectStructure: (structureId: string, at: LatLon): void => { go({ ...CLOSED, cell: at, building: structureId }); },
    clearSelection: (): void => { go(CLOSED); },
    toggleChronicle: (): void => { go({ ...CLOSED, chronicle: hasSelection || !link.chronicle ? link.chronicle ?? "stories" : null }); },
    setChronicleTab: (chronicle: ChronicleTab | null): void => { go({ chronicle }); },
    closePanels: (): void => { go({ ...CLOSED, chronicle: null }); },
    openHome: (): void => { go({ home: true }); },
    closeHome: (): void => { go({ home: false }); },
    openFollowing: (): void => { go({ following: true }); },
    closeFollowing: (): void => { go({ following: false }); },
    /** The Chronicle stays open under it, for coming back to. */
    openStory: (story: string, replace?: boolean): void => { go({ ...CLOSED, story }, replace); },
    closeStory: (): void => { go({ story: null }); },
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
    ...intro, ...panels, selection, chronicleTab: link.chronicle, isHomeOpen: link.home, isFollowingOpen: link.following, storyId: link.story, joinTab: link.join, shareCard, setShareCard, picking, setPicking, marker, setMarker, stopPicking, landing, setLanding,
    settings, changeSettings: change, dismiss, hasPanel: link.story === null && (selection.kind !== "none" || link.chronicle !== null),
  };
}

export type Ui = ReturnType<typeof useUi>;

/** Nothing the viewer has opened, or came for by a link, is ever covered. */
export function isFree({ isHomeOpen, isFollowingOpen, storyId, hasPanel, joinTab, picking, shareCard }: Ui): boolean {
  return !isHomeOpen && !isFollowingOpen && storyId === null && !hasPanel && joinTab === null && picking === "none" && shareCard === null;
}
