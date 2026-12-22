import type { ReactElement } from "react";
import { scaleBar } from "../heading.js";
import type { InputMode } from "../input.js";
import { Icon } from "./Icon.js";
import { Tabs, type TabOption } from "./Tabs.js";
import type { TextSize, ViewSettings } from "./view-settings.js";

export interface CameraControlsProps {
  readonly touring: boolean;
  readonly kmPerPx: number;
  readonly hasMiniGlobe: boolean;
  readonly isOpen: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly settings: ViewSettings;
  readonly onChangeSettings: (patch: Partial<ViewSettings>) => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onHome: () => void;
  readonly onEarth: () => void;
  readonly onToggleTour: () => void;
}

const INPUT_MODES: readonly TabOption<InputMode>[] = [{ id: "auto", label: "Auto" }, { id: "trackpad", label: "Trackpad" }, { id: "mouse", label: "Mouse" }];
const TEXT_SIZES: readonly TabOption<TextSize>[] = [{ id: "normal", label: "Normal" }, { id: "large", label: "Large" }, { id: "huge", label: "Largest" }];
const KEYS: readonly (readonly [string, string])[] = [["Arrows", "Move"], ["R", "Back to the robots"], ["Space", "Guided tour"], ["H", "Chronicle"], ["Esc", "Close"]];

function Switch(props: { readonly label: string; readonly on: boolean; readonly onChange: (next: boolean) => void }): ReactElement {
  return (
    <button type="button" role="switch" aria-checked={props.on} className="switch-row" onClick={() => props.onChange(!props.on)}>
      <span>{props.label}</span><span className={props.on ? "switch on" : "switch"} />
    </button>
  );
}

function SettingsPopover(props: CameraControlsProps): ReactElement {
  const { settings: s, onChangeSettings: set } = props;
  const byTouch = window.matchMedia("(pointer: coarse)").matches;
  return (
    <div className="popover-panel settings-popover" role="group" aria-label="Settings">
      <div className="setting-label">Text size</div>
      <Tabs label="Text size" options={TEXT_SIZES} value={s.textSize} onChange={(textSize) => set({ textSize })} />
      {byTouch ? null : <><div className="setting-label">Scroll with</div><Tabs label="Scroll with" options={INPUT_MODES} value={s.inputMode} onChange={(inputMode) => set({ inputMode })} /></>}
      <Switch label="Speech bubbles" on={s.showBubbles} onChange={(showBubbles) => set({ showBubbles })} />
      <Switch label="Territory borders" on={s.showTerritory} onChange={(showTerritory) => set({ showTerritory })} />
      <Switch label="Cell outlines" on={s.showCells} onChange={(showCells) => set({ showCells })} />
      <Switch label="Sound" on={s.sfxEnabled} onChange={(sfxEnabled) => set({ sfxEnabled })} />
      <Switch label="Reduced motion" on={s.reducedMotion} onChange={(reducedMotion) => set({ reducedMotion })} />
      {byTouch ? null : <dl className="keys">{KEYS.map(([key, what]) => <div key={key} className="row-between"><dt>{key}</dt><dd>{what}</dd></div>)}</dl>}
    </div>
  );
}

export function CameraControls(props: CameraControlsProps): ReactElement {
  const { isOpen: open } = props;
  const active = (on: boolean): string => (on ? "btn btn-icon btn-active" : "btn btn-icon");
  const bar = scaleBar(props.kmPerPx, 110);
  return (
    <div className="controls">
      {open ? <SettingsPopover {...props} /> : null}
      <div className="scale-bar" aria-label={`Scale: ${bar.label}`}><span>{bar.label}</span><span className="scale-line" style={{ width: bar.px }} /></div>
      <div className="control-strip">
        <button type="button" className="btn btn-icon" title="Zoom in" aria-label="Zoom in" onClick={props.onZoomIn}><Icon name="plus" /></button>
        <button type="button" className="btn btn-icon" title="Zoom out" aria-label="Zoom out" onClick={props.onZoomOut}><Icon name="minus" /></button>
        <button type="button" className="btn btn-icon" title="Back to the robots (R)" aria-label="Back to the robots" onClick={props.onHome}><Icon name="target" /></button>
        <button type="button" className={active(props.touring)} title="Guided tour (Space)" aria-label="Guided tour" aria-pressed={props.touring} onClick={props.onToggleTour}><Icon name="camera" /></button>
        <button type="button" className={active(open)} title="Settings" aria-label="Settings" aria-expanded={open} onClick={() => { props.onOpen(!open); }}><Icon name="settings" /></button>
      </div>
      {props.hasMiniGlobe ? <button type="button" className="mini-globe" title="See the whole Earth" aria-label="See the whole Earth" onClick={props.onEarth} /> : null}
    </div>
  );
}
