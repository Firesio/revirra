import { useState, type ReactElement } from "react";
import type { InputMode } from "../camera.js";
import { Icon } from "./Icon.js";
import { Tabs, type TabOption } from "./Tabs.js";
import { TEXT_SIZES, type TextSize } from "./text-size.js";

export interface ViewSettings {
  readonly showBubbles: boolean;
  readonly showTerritory: boolean;
  readonly sfxEnabled: boolean;
  readonly reducedMotion: boolean;
  readonly inputMode: InputMode;
  readonly textSize: TextSize;
}

export interface CameraControlsProps {
  readonly autoDirector: boolean;
  readonly settings: ViewSettings;
  readonly onChangeSettings: (patch: Partial<ViewSettings>) => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
  readonly onToggleAutoDirector: () => void;
}

const INPUT_MODES: readonly TabOption<InputMode>[] = [{ id: "auto", label: "Auto" }, { id: "trackpad", label: "Trackpad" }, { id: "mouse", label: "Mouse" }];

function Switch(props: { readonly label: string; readonly on: boolean; readonly onChange: (next: boolean) => void }): ReactElement {
  return (
    <button type="button" role="switch" aria-checked={props.on} className="switch-row" onClick={() => props.onChange(!props.on)}>
      <span>{props.label}</span><span className={props.on ? "switch on" : "switch"} />
    </button>
  );
}

function SettingsPopover(props: CameraControlsProps): ReactElement {
  const { settings: s, onChangeSettings: set } = props;
  return (
    <div className="popover-panel settings-popover" role="group" aria-label="Settings">
      <div className="setting-label">Text size</div>
      <Tabs label="Text size" options={TEXT_SIZES} value={s.textSize} onChange={(textSize) => set({ textSize })} />
      <div className="setting-label">Scrolling</div>
      <Tabs label="Scrolling" options={INPUT_MODES} value={s.inputMode} onChange={(inputMode) => set({ inputMode })} />
      <Switch label="Speech bubbles" on={s.showBubbles} onChange={(showBubbles) => set({ showBubbles })} />
      <Switch label="Territory borders" on={s.showTerritory} onChange={(showTerritory) => set({ showTerritory })} />
      <Switch label="Sound" on={s.sfxEnabled} onChange={(sfxEnabled) => set({ sfxEnabled })} />
      <Switch label="Reduced motion" on={s.reducedMotion} onChange={(reducedMotion) => set({ reducedMotion })} />
    </div>
  );
}

export function CameraControls(props: CameraControlsProps): ReactElement {
  const [open, setOpen] = useState(false);
  const active = (on: boolean): string => (on ? "btn btn-icon btn-active" : "btn btn-icon");
  return (
    <div className="cam-controls">
      {open ? <SettingsPopover {...props} /> : null}
      <div className="cam-strip">
        <button type="button" className="btn btn-icon" title="Zoom in" aria-label="Zoom in" onClick={props.onZoomIn}><Icon name="plus" /></button>
        <button type="button" className="btn btn-icon" title="Zoom out" aria-label="Zoom out" onClick={props.onZoomOut}><Icon name="minus" /></button>
        <button type="button" className="btn btn-icon" title="Back to the fleet (R)" aria-label="Back to the fleet" onClick={props.onReset}><Icon name="target" /></button>
        <button type="button" className={active(props.autoDirector)} title="Auto-Director (Space)" aria-label="Auto-Director" aria-pressed={props.autoDirector} onClick={props.onToggleAutoDirector}><Icon name="camera" /></button>
        <button type="button" className={active(open)} title="Settings" aria-label="Settings" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Icon name="settings" /></button>
      </div>
    </div>
  );
}
