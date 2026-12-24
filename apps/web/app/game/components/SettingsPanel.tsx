/** How this viewer likes to watch. Loaded when first opened. */

import type { ReactElement } from "react";
import { SwitchRow } from "../../ui/switch.tsx";
import { ToggleGroup } from "../../ui/toggle-group.tsx";
import type { Option } from "../../ui/segmented.ts";
import type { InputMode } from "../input.js";
import type { TextSize, ViewSettings } from "./view-settings.js";

const INPUT_MODES: readonly Option<InputMode>[] = [{ id: "auto", label: "Auto" }, { id: "trackpad", label: "Trackpad" }, { id: "mouse", label: "Mouse" }];
const TEXT_SIZES: readonly Option<TextSize>[] = [{ id: "normal", label: "Normal" }, { id: "large", label: "Large" }, { id: "huge", label: "Largest" }];
const KEYS: readonly (readonly [string, string])[] = [["Arrows", "Move"], ["R", "Back to the robots"], ["Space", "Guided tour"], ["H", "Chronicle"], ["Esc", "Close"]];
const LABEL = "mb-1 text-f14 font-semibold";

export function SettingsPanel(props: { readonly settings: ViewSettings; readonly onChange: (patch: Partial<ViewSettings>) => void }): ReactElement {
  const { settings: s, onChange: set } = props;
  const byTouch = window.matchMedia("(pointer: coarse)").matches;
  return (
    <>
      <div className={LABEL}>Text size</div>
      <ToggleGroup label="Text size" className="mb-2.5" options={TEXT_SIZES} value={s.textSize} onChange={(textSize) => { set({ textSize }); }} />
      {byTouch ? null : <><div className={LABEL}>Scroll with</div><ToggleGroup label="Scroll with" className="mb-2.5" options={INPUT_MODES} value={s.inputMode} onChange={(inputMode) => { set({ inputMode }); }} /></>}
      <SwitchRow label="Speech bubbles" on={s.showBubbles} onChange={(showBubbles) => { set({ showBubbles }); }} />
      <SwitchRow label="Territory borders" on={s.showTerritory} onChange={(showTerritory) => { set({ showTerritory }); }} />
      <SwitchRow label="Flags of robots" on={s.showFlags} onChange={(showFlags) => { set({ showFlags }); }} />
      <SwitchRow label="All deposits" on={s.showDeposits} onChange={(showDeposits) => { set({ showDeposits }); }} />
      <SwitchRow label="Cell outlines" on={s.showCells} onChange={(showCells) => { set({ showCells }); }} />
      <SwitchRow label="Sound" on={s.sfxEnabled} onChange={(sfxEnabled) => { set({ sfxEnabled }); }} />
      <SwitchRow label="Reduced motion" on={s.reducedMotion} onChange={(reducedMotion) => { set({ reducedMotion }); }} />
      {byTouch ? null : <dl className="mt-2 border-t border-edge pt-2 text-f13 text-muted">{KEYS.map(([key, what]) => <div key={key} className="flex items-center justify-between gap-2"><dt className="font-bold text-ink">{key}</dt><dd>{what}</dd></div>)}</dl>}
    </>
  );
}
