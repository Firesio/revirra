import { useState, type ReactElement, type ReactNode } from "react";
import { type DayPart, dayPart, formatWeather } from "../display-format.js";
import type { IconName } from "../icons.js";
import type { PlanetOverview, SectorBootstrap, ViewTier } from "../types.js";
import { Icon } from "./Icon.js";

export interface MissionFigures {
  readonly powerOnline: number;
  readonly vaultsFound: number;
  readonly vaultsIntact: number;
  readonly beliefPct: number;
  readonly beliefAlert: "ok" | "warn" | "danger";
}

export interface WorldHudProps {
  readonly viewTier: ViewTier;
  readonly sector: SectorBootstrap;
  readonly planet: PlanetOverview;
  readonly mission: MissionFigures;
  readonly streamStatus: "connecting" | "live" | "offline";
  readonly onSelectTier: (tier: ViewTier) => void;
}

const TIERS: readonly { readonly id: ViewTier; readonly label: string; readonly icon: IconName }[] = [
  { id: "earth", label: "Earth", icon: "earth" },
  { id: "regional", label: "SF Bay", icon: "map" },
  { id: "tactical", label: "Ground", icon: "hex" },
];

const DAY_PART_COLOR: Readonly<Record<DayPart, string>> = { Night: "#93c5fd", Dawn: "#fdba74", Day: "#fde68a", Dusk: "#fdba74" };

function Stat(props: { readonly icon: IconName; readonly color: string; readonly label: string; readonly value: string; readonly title: string }): ReactElement {
  return <span className="hud-stat" title={props.title} style={{ color: props.color }}><Icon name={props.icon} size={14} /><span className="hud-stat-label">{props.label}</span> {props.value}</span>;
}

function PlanetStats(props: { readonly planet: PlanetOverview }): ReactElement {
  const { planet: p } = props;
  return (
    <>
      <Stat icon="dots" color="#5eead4" label="Robots" value={String(p.totalLiveUnits)} title="Robots active on Earth" />
      <Stat icon="flask" color="#fcd34d" label="Soil pH" value={String(p.globalAvgPh)} title="Average soil pH. Healthy ground is near 7" />
      <Stat icon="leaf" color="#86efac" label="Living" value={`${String(p.biospherePct)}%`} title="Share of the surveyed ground that is alive again" />
    </>
  );
}

function MissionStats(props: { readonly mission: MissionFigures; readonly sector: SectorBootstrap }): ReactElement {
  const { mission: m, sector } = props;
  const beliefColor = m.beliefAlert === "danger" ? "#fca5a5" : m.beliefAlert === "warn" ? "#fcd34d" : "#c4b5fd";
  return (
    <>
      <Stat icon="bolt" color={m.powerOnline > 0 ? "#5eead4" : "#fcd34d"} label="Power" value={String(m.powerOnline)} title="Power plants online" />
      {m.vaultsFound > 0 ? <Stat icon="snow" color={m.vaultsIntact < m.vaultsFound ? "#fca5a5" : "#67e8f9"} label="Vaults" value={`${String(m.vaultsIntact)}/${String(m.vaultsFound)}`} title="Bio-Vaults still intact, of those found" /> : null}
      <Stat icon="leaf" color={sector.revivedGreenHexes > 0 ? "#86efac" : "#cbd5e1"} label="Living" value={`${String(sector.revivedGreenHexes)}/${String(sector.cells.length)}`} title="Cells brought back to life" />
      {sector.units.length > 0 ? <Stat icon="anchor" color={beliefColor} label="Belief" value={`${String(m.beliefPct)}%`} title="Reality Anchor: how firmly the fleet believes in its world. Only observers see this." /> : null}
    </>
  );
}

/** Small screens show icons and numbers; a tap spells them out, since there is no pointer to hover with. */
function StatStrip(props: { readonly children: ReactNode }): ReactElement {
  const [named, setNamed] = useState(false);
  return <button type="button" className={named ? "hud-meta-strip stat-strip named" : "hud-meta-strip stat-strip"} aria-label="Sector figures" aria-pressed={named} onClick={() => setNamed((v) => !v)}>{props.children}</button>;
}

export function WorldHud(props: WorldHudProps): ReactElement {
  const { sector } = props;
  const day = Math.max(1, Math.floor((Date.parse(sector.epochIso) - Date.UTC(2427, 3, 12, 8, 0, 0)) / 86_400_000) + 1);
  const part = dayPart(sector.dayPhase);
  const live = props.streamStatus === "live";
  return (
    <>
      <nav className="hud-pill-bar" aria-label="World Scale">
        {TIERS.map((t) => (
          <button key={t.id} type="button" className={props.viewTier === t.id ? "crumb-btn active" : "crumb-btn"} aria-pressed={props.viewTier === t.id} onClick={() => props.onSelectTier(t.id)}><Icon name={t.icon} size={14} />{t.label}</button>
        ))}
      </nav>
      <div className="hud-meta-strip">
        <span className="hud-stat"><span className={live ? "live-dot" : "live-dot warn"} />{live ? "Live" : "Reconnecting"}</span>
        <span>Day {day} {sector.epochIso.slice(11, 16)}</span>
        {props.viewTier === "earth" ? null : <span style={{ color: DAY_PART_COLOR[part] }}>{part}</span>}
        {props.viewTier === "earth" || sector.weather === "clear" ? null : <span className="sev-warn">{formatWeather(sector.weather)}</span>}
      </div>
      <StatStrip>{props.viewTier === "earth" ? <PlanetStats planet={props.planet} /> : <MissionStats mission={props.mission} sector={sector} />}</StatStrip>
    </>
  );
}

export type DirectorAction = "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry";

const DIRECTOR_ACTIONS: readonly { readonly id: DirectorAction; readonly label: string }[] = [
  { id: "advance_15m", label: "+15m" }, { id: "advance_1h", label: "+1h" }, { id: "acid_dust_front", label: "Dust Storm" },
  { id: "acid_monsoon", label: "Monsoon" }, { id: "orbital_debris_reentry", label: "Debris Drop" },
];

function LocalEvents(props: { readonly onAction: (action: DirectorAction) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div className="local-events">
      <button type="button" className={open ? "btn btn-active" : "btn"} onClick={() => setOpen((v) => !v)}><Icon name="bolt" size={14} />Events</button>
      {open ? (
        <div className="popover-panel director-popover">
          <div className="muted popover-title">Local test events</div>
          <div className="chip-row">{DIRECTOR_ACTIONS.map((a) => <button key={a.id} type="button" className="btn" onClick={() => { setOpen(false); props.onAction(a.id); }}>{a.label}</button>)}</div>
        </div>
      ) : null}
    </div>
  );
}

export function TopActions(props: {
  readonly highlightCount: number; readonly showChronicle: boolean; readonly isLocalhost: boolean;
  readonly onToggleChronicle: () => void; readonly onOpenConnect: () => void; readonly onDirectorAction: (action: DirectorAction) => void;
}): ReactElement {
  return (
    <div className="hud-actions">
      <button type="button" className={props.showChronicle ? "btn btn-active" : "btn"} aria-label="Chronicle" aria-pressed={props.showChronicle} title="Chronicle (H)" onClick={props.onToggleChronicle}>
        <Icon name="log" size={15} /><span className="wide-only">Chronicle</span>{props.highlightCount > 0 ? <span className="badge-count">{props.highlightCount}</span> : null}
      </button>
      {props.isLocalhost ? <LocalEvents onAction={props.onDirectorAction} /> : null}
      <button type="button" className="btn btn-primary" onClick={props.onOpenConnect}>Connect<span className="wide-only"> agent</span></button>
    </div>
  );
}
