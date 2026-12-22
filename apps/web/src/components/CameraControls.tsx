import { useState, type ReactElement } from "react";
import type { InputMode } from "../camera.js";

export interface CameraControlsProps {
  readonly autoDirector: boolean;
  readonly sfxEnabled: boolean;
  readonly reducedMotion: boolean;
  readonly showBubbles: boolean;
  readonly showTerritory?: boolean;
  readonly inputMode?: InputMode;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
  readonly onToggleAutoDirector: () => void;
  readonly onToggleSfx: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onToggleBubbles: () => void;
  readonly onToggleTerritory?: () => void;
  readonly onCycleInputMode?: () => void;
}

const INPUT_MODE_LABEL: Readonly<Record<InputMode, string>> = {
  auto: "Auto",
  trackpad: "Trackpad",
  mouse: "Mouse",
};

const INPUT_MODE_ICON: Readonly<Record<InputMode, string>> = {
  auto: "◎",
  trackpad: "▭",
  mouse: "🖱",
};

function ViewSettingsPopover(props: CameraControlsProps): ReactElement {
  const showTerr = props.showTerritory !== false;
  return (
    <div className="popover-panel">
      <div className="muted" style={{ fontWeight: 600, marginBottom: 8 }}>View Settings</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <button type="button" className={props.showBubbles ? "btn btn-active" : "btn"} onClick={props.onToggleBubbles}>
          Map Bubbles: {props.showBubbles ? "On" : "Off"}
        </button>
        {props.onToggleTerritory ? (
          <button type="button" className={showTerr ? "btn btn-active" : "btn"} onClick={props.onToggleTerritory}>
            Territory Borders: {showTerr ? "On" : "Off"}
          </button>
        ) : null}
        <button type="button" className={props.reducedMotion ? "btn btn-active" : "btn"} onClick={props.onToggleReducedMotion}>
          Reduced Motion: {props.reducedMotion ? "On" : "Off"}
        </button>
      </div>
    </div>
  );
}

export function CameraControls(props: CameraControlsProps): ReactElement {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mode: InputMode = props.inputMode ?? "auto";
  const showTerr = props.showTerritory !== false;
  return (
    <div className="cam-controls">
      {settingsOpen ? <ViewSettingsPopover {...props} /> : null}
      <div className="cam-strip">
        {props.onCycleInputMode ? (
          <button type="button" className="btn cam-mode-btn" title={`Input Mode: ${INPUT_MODE_LABEL[mode]} (click to cycle Auto / Trackpad / Mouse)`} aria-label={`Input Mode ${INPUT_MODE_LABEL[mode]}`} onClick={props.onCycleInputMode}>
            {INPUT_MODE_ICON[mode]} <span>{INPUT_MODE_LABEL[mode]}</span>
          </button>
        ) : null}
        {props.onToggleTerritory ? (
          <button type="button" className={showTerr ? "btn btn-icon btn-active" : "btn btn-icon"} title="Toggle Territory Borders" aria-label="Toggle Territory Borders" onClick={props.onToggleTerritory}>⬡</button>
        ) : null}
        <button type="button" className="btn btn-icon" title="Zoom In" aria-label="Zoom In" onClick={props.onZoomIn}>+</button>
        <button type="button" className="btn btn-icon" title="Zoom Out" aria-label="Zoom Out" onClick={props.onZoomOut}>−</button>
        <button type="button" className="btn btn-icon" title="Reset View (R / 0)" aria-label="Reset View" onClick={props.onReset}>⌖</button>
        <button type="button" className={props.autoDirector ? "btn btn-icon btn-active" : "btn btn-icon"} title="Auto-Director (Space)" aria-label="Toggle Auto-Director" onClick={props.onToggleAutoDirector}>🎬</button>
        <button type="button" className={props.sfxEnabled ? "btn btn-icon btn-active" : "btn btn-icon"} title="Toggle Sound" aria-label="Toggle Sound" onClick={props.onToggleSfx}>{props.sfxEnabled ? "🔊" : "🔇"}</button>
        <button type="button" className={settingsOpen ? "btn btn-icon btn-active" : "btn btn-icon"} title="Settings" aria-label="Settings" onClick={() => setSettingsOpen((v) => !v)}>⚙</button>
      </div>
    </div>
  );
}
