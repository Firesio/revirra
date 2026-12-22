import { useState, type ReactElement } from "react";

export interface CameraControlsProps {
  readonly autoDirector: boolean;
  readonly sfxEnabled: boolean;
  readonly reducedMotion: boolean;
  readonly showBubbles: boolean;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
  readonly onToggleAutoDirector: () => void;
  readonly onToggleSfx: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onToggleBubbles: () => void;
}

export function CameraControls(props: CameraControlsProps): ReactElement {
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <div className="cam-controls">
      {settingsOpen ? (
        <div className="popover-panel">
          <div className="muted" style={{ fontWeight: 600, marginBottom: 8 }}>View Settings</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button type="button" className={props.showBubbles ? "btn btn-active" : "btn"} onClick={props.onToggleBubbles}>
              Map Bubbles: {props.showBubbles ? "On" : "Off"}
            </button>
            <button type="button" className={props.reducedMotion ? "btn btn-active" : "btn"} onClick={props.onToggleReducedMotion}>
              Reduced Motion: {props.reducedMotion ? "On" : "Off"}
            </button>
          </div>
        </div>
      ) : null}
      <div className="cam-strip">
        <button type="button" className="btn btn-icon" title="Zoom In" aria-label="Zoom In" onClick={props.onZoomIn}>+</button>
        <button type="button" className="btn btn-icon" title="Zoom Out" aria-label="Zoom Out" onClick={props.onZoomOut}>−</button>
        <button type="button" className="btn btn-icon" title="Reset View (R)" aria-label="Reset View" onClick={props.onReset}>⌖</button>
        <button type="button" className={props.autoDirector ? "btn btn-icon btn-active" : "btn btn-icon"} title="Auto-Director (Space)" aria-label="Toggle Auto-Director" onClick={props.onToggleAutoDirector}>🎬</button>
        <button type="button" className={props.sfxEnabled ? "btn btn-icon btn-active" : "btn btn-icon"} title="Toggle Sound" aria-label="Toggle Sound" onClick={props.onToggleSfx}>{props.sfxEnabled ? "🔊" : "🔇"}</button>
        <button type="button" className={settingsOpen ? "btn btn-icon btn-active" : "btn btn-icon"} title="Settings" aria-label="Settings" onClick={() => setSettingsOpen((v) => !v)}>⚙</button>
      </div>
    </div>
  );
}
