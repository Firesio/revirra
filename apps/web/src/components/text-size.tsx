/** The viewer's text size: scales the HUD through the root font size and the map text through the renderer. */

import { useEffect, useState } from "react";
import type { TabOption } from "./Tabs.js";

export type TextSize = "normal" | "large" | "huge";

export const TEXT_SIZES: readonly TabOption<TextSize>[] = [{ id: "normal", label: "Normal" }, { id: "large", label: "Large" }, { id: "huge", label: "Largest" }];

const SCALE: Readonly<Record<TextSize, number>> = { normal: 1, large: 1.18, huge: 1.4 };
const STORAGE_KEY = "revirra.textSize";

export function textScaleOf(size: TextSize): number {
  return SCALE[size];
}

function readStored(): TextSize {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === "large" || raw === "huge" ? raw : "normal";
  } catch {
    return "normal";
  }
}

export function useTextSize(): readonly [TextSize, (next: TextSize) => void] {
  const [size, setSize] = useState<TextSize>(readStored);
  useEffect(() => {
    document.documentElement.style.fontSize = `${String(SCALE[size] * 100)}%`;
    try { window.localStorage.setItem(STORAGE_KEY, size); } catch { /* Private browsing: the choice lasts for this visit. */ }
  }, [size]);
  return [size, setSize];
}
