import type { ReactElement } from "react";
import type { WeatherKind } from "../types.js";

export interface TopBarProps {
  readonly sectorTitle: string;
  readonly epochIso: string;
  readonly weather: WeatherKind;
  readonly dayPhase: number;
  readonly activeUnits: number;
  readonly revivedGreenHexes: number;
  readonly streamStatus: "connecting" | "live" | "offline";
  readonly usedDemoFallback: boolean;
  readonly autoDirector: boolean;
  readonly showHighlights: boolean;
  readonly reducedMotion: boolean;
  readonly onToggleHighlights: () => void;
  readonly onToggleAutoDirector: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onOpenRecap: () => void;
  readonly onOpenDeploy: () => void;
}

function weatherLabel(weather: WeatherKind, dayPhase: number): string {
  const timeOfDay = dayPhase < 0.25 || dayPhase > 0.82 ? "Night" : "Day";
  if (weather === "acid_dust_front") return `${timeOfDay} · Acid Dust Front`;
  if (weather === "acid_monsoon") return `${timeOfDay} · Acid Monsoon`;
  if (weather === "thermal_inversion") return `${timeOfDay} · Thermal Inversion`;
  return `${timeOfDay} · Clear`;
}

export function TopBar(props: TopBarProps): ReactElement {
  const epochShort = props.epochIso.replace("T", " ").slice(0, 16);
  const weatherClass = props.weather === "clear" ? "pill" : "pill pill-warn";
  const statusTag = props.usedDemoFallback ? "Demo Snapshot" : props.streamStatus.toUpperCase();
  return (
    <header className="hud-top">
      <div className="hud-group">
        <span className="hud-title">REVIRRA PROJECT // {props.sectorTitle} // EPOCH {epochShort}</span>
        <span className={weatherClass}>{weatherLabel(props.weather, props.dayPhase)}</span>
        <span className="pill">Units: {props.activeUnits}</span>
        <span className="pill pill-green">Green Hexes: {props.revivedGreenHexes}</span>
        <span className="pill mono">{statusTag}</span>
      </div>
      <div className="hud-group">
        <button type="button" className={props.showHighlights ? "btn btn-active" : "btn"} aria-label="Toggle Highlights Drawer (H)" aria-pressed={props.showHighlights} onClick={props.onToggleHighlights}>
          Highlights
        </button>
        <button type="button" className={props.autoDirector ? "btn btn-active" : "btn"} aria-label="Toggle Auto-Director (Space)" aria-pressed={props.autoDirector} onClick={props.onToggleAutoDirector}>
          Auto-Director
        </button>
        <button type="button" className="btn" aria-label="Open While You Were Away Recap" onClick={props.onOpenRecap}>
          Recap
        </button>
        <button type="button" className={props.reducedMotion ? "btn btn-active" : "btn"} aria-label="Toggle Reduced Motion" aria-pressed={props.reducedMotion} onClick={props.onToggleReducedMotion}>
          {props.reducedMotion ? "Motion: Reduced" : "Motion: Full"}
        </button>
        <button type="button" className="btn btn-primary" aria-label="Deploy Autonomous Unit" onClick={props.onOpenDeploy}>
          + Deploy Unit
        </button>
      </div>
    </header>
  );
}
