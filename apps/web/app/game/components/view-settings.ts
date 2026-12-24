/** How this viewer likes to watch. Kept in the browser, so it is set once. */

import { useCallback, useEffect, useState } from "react";
import type { InputMode } from "../input.js";

export type TextSize = "normal" | "large" | "huge";

export interface ViewSettings {
  readonly showBubbles: boolean;
  readonly showTerritory: boolean;
  /** Every deposit with its sign, and not only where somebody digs or looks. */
  readonly showDeposits: boolean;
  readonly showFlags: boolean;
  readonly showCells: boolean;
  readonly sfxEnabled: boolean;
  readonly reducedMotion: boolean;
  readonly inputMode: InputMode;
  readonly textSize: TextSize;
}

const SCALE: Readonly<Record<TextSize, number>> = { normal: 1, large: 1.18, huge: 1.4 };
const STORAGE_KEY = "revirra.view";

/** Scales the panels through the root font size and the words on the map through the renderer. */
export function textScaleOf(size: TextSize): number {
  return SCALE[size];
}

function readStored(): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return typeof raw === "object" && raw !== null ? { ...raw } : {};
  } catch {
    return {};
  }
}

function initialSettings(): ViewSettings {
  const stored = readStored();
  const flag = (key: string, otherwise: boolean): boolean => { const v = stored[key]; return typeof v === "boolean" ? v : otherwise; };
  const { inputMode, textSize } = stored;
  return {
    showBubbles: flag("showBubbles", true), showTerritory: flag("showTerritory", true), showDeposits: flag("showDeposits", false), showFlags: flag("showFlags", true), showCells: flag("showCells", false), sfxEnabled: flag("sfxEnabled", false),
    reducedMotion: flag("reducedMotion", window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    inputMode: inputMode === "trackpad" || inputMode === "mouse" ? inputMode : "auto",
    textSize: textSize === "large" || textSize === "huge" ? textSize : "normal",
  };
}

export function useViewSettings() {
  const [settings, setSettings] = useState<ViewSettings>(initialSettings);
  const change = useCallback((patch: Partial<ViewSettings>): void => {
    setSettings((before) => ({ ...before, ...patch }));
    // Only what was chosen is kept, so the system's own wish for less motion still counts.
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readStored(), ...patch })); } catch { /* Private browsing: the choice lasts for this visit. */ }
  }, []);
  useEffect(() => { document.documentElement.style.fontSize = `${String(SCALE[settings.textSize] * 100)}%`; }, [settings.textSize]);
  useEffect(() => { document.documentElement.toggleAttribute("data-reduced-motion", settings.reducedMotion); }, [settings.reducedMotion]);
  return { settings, change };
}
