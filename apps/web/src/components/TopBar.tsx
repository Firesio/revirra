import { useState, type ReactElement } from "react";
import { formatWeather } from "../display-format.js";
import type { ViewTier, WeatherKind } from "../types.js";

export interface TopBarProps {
  readonly viewTier: ViewTier;
  readonly sectorTitle: string;
  readonly epochIso: string;
  readonly weather: WeatherKind;
  readonly dayPhase: number;
  readonly activeUnits: number;
  readonly revivedGreenHexes: number;
  readonly totalHexes: number;
  readonly powerOnlineCount: number;
  readonly vaultIntact: boolean;
  readonly vaultSeeds: number;
  readonly fleetBeliefPct: number;
  readonly beliefAlert: "ok" | "warn" | "danger";
  readonly highlightCount: number;
  readonly streamStatus: "connecting" | "live" | "offline";
  readonly usedDemoFallback: boolean;
  readonly showChronicle: boolean;
  readonly isLocalhost: boolean;
  readonly onSelectTier: (tier: ViewTier) => void;
  readonly onToggleChronicle: () => void;
  readonly onOpenDeploy: () => void;
  readonly onOpenSandbox: () => void;
  readonly onDirectorAction: (action: "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry") => void;
}

function BreadcrumbAndMeta(props: TopBarProps): ReactElement {
  const dayNum = Math.max(1, Math.floor((Date.parse(props.epochIso) - Date.UTC(2427, 3, 12, 8, 0, 0)) / 86_400_000) + 1);
  const shortTime = props.epochIso.slice(11, 16);
  return (
    <div className="hud-corner-left">
      <nav className="hud-pill-bar" aria-label="World Scale">
        <button type="button" className={props.viewTier === "earth" ? "crumb-btn active" : "crumb-btn"} onClick={() => props.onSelectTier("earth")}>🌍 Earth</button>
        <span className="crumb-sep">›</span>
        <button type="button" className={props.viewTier === "regional" ? "crumb-btn active" : "crumb-btn"} onClick={() => props.onSelectTier("regional")}>🗺 SF Bay #01</button>
        <span className="crumb-sep">›</span>
        <button type="button" className={props.viewTier === "tactical" ? "crumb-btn active" : "crumb-btn"} onClick={() => props.onSelectTier("tactical")}>⬡ Tactical</button>
      </nav>
      <div className="hud-meta-strip">
        <span className={props.usedDemoFallback ? "live-dot warn" : "live-dot"} title={props.usedDemoFallback ? "Preview Mode" : props.streamStatus} />
        <span>{props.usedDemoFallback ? "Preview" : "Live"}</span><span className="muted">·</span>
        <span>Day {dayNum} {shortTime}</span><span className="muted">·</span>
        <span className={props.weather === "clear" ? "" : "sev-warn"}>{formatWeather(props.weather, props.dayPhase)}</span>
      </div>
      <div className="hud-meta-strip">
        <span style={{ color: props.powerOnlineCount > 0 ? "#5eead4" : "#fcd34d" }}>⚡ Power {props.powerOnlineCount}/1</span><span className="muted">·</span>
        <span style={{ color: props.vaultIntact ? "#67e8f9" : "#f87171" }}>{props.vaultIntact ? `❄ Bio-Vault Safe (${props.vaultSeeds}/3)` : "⚠ Bio-Vault Stripped"}</span><span className="muted">·</span>
        <span style={{ color: props.revivedGreenHexes > 0 ? "#4ade80" : "#cbd5e1" }}>🌿 {props.revivedGreenHexes}/{props.totalHexes}</span><span className="muted">·</span>
        <span style={{ color: props.beliefAlert === "danger" ? "#f87171" : props.beliefAlert === "warn" ? "#fcd34d" : "#a78bfa" }} title="Observer-only Reality Anchor belief score">🧠 Belief {props.fleetBeliefPct}%</span>
      </div>
    </div>
  );
}

export function TopBar(props: TopBarProps): ReactElement {
  const [dirOpen, setDirOpen] = useState(false);
  const fire = (a: "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry"): void => { setDirOpen(false); props.onDirectorAction(a); };
  return (
    <>
      <BreadcrumbAndMeta {...props} />
      <div className="hud-corner-right">
        <button type="button" className={props.showChronicle ? "btn btn-active" : "btn"} aria-pressed={props.showChronicle} onClick={props.onToggleChronicle}>
          Chronicle {props.highlightCount > 0 ? <span className="badge-count">{props.highlightCount}</span> : null}
        </button>
        {props.isLocalhost ? (
          <>
            <button type="button" className="btn" onClick={props.onOpenSandbox}>🧪 Sandbox</button>
            <div style={{ position: "relative" }}>
            <button type="button" className={dirOpen ? "btn btn-active" : "btn"} onClick={() => setDirOpen((v) => !v)}>⚡ Events</button>
            {dirOpen ? (
              <div className="popover-panel" style={{ position: "absolute", top: 42, right: 0 }}>
                <div className="muted" style={{ marginBottom: 6, fontWeight: 600 }}>Live World Director</div>
                <div className="chip-row">
                  <button type="button" className="btn" onClick={() => fire("advance_15m")}>+15m</button>
                  <button type="button" className="btn" onClick={() => fire("advance_1h")}>+1h</button>
                  <button type="button" className="btn" onClick={() => fire("acid_dust_front")}>Dust Storm</button>
                  <button type="button" className="btn" onClick={() => fire("acid_monsoon")}>Monsoon</button>
                  <button type="button" className="btn" onClick={() => fire("orbital_debris_reentry")}>Debris Drop</button>
                </div>
              </div>
            ) : null}
          </div>
          </>
        ) : null}
        <button type="button" className="btn btn-primary" onClick={props.onOpenDeploy}>+ Deploy</button>
      </div>
    </>
  );
}
