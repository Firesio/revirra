import { useState, type ReactElement } from "react";
import type { AwayRecapData, ChronicleSnapshot, HighlightItem, HighlightsSnapshot, PlateTallyView, SectorBootstrap, SponsorNodeView } from "../types.js";

export interface HighlightsDrawerProps {
  readonly highlights: HighlightsSnapshot;
  readonly chronicle: ChronicleSnapshot;
  readonly recap: AwayRecapData;
  readonly sector?: SectorBootstrap;
  readonly sponsorNode?: SponsorNodeView | null;
  readonly onJumpToHex: (h3Index: string, unitId?: string) => void;
  readonly onExportCard: (item: HighlightItem) => void;
  readonly onClose: () => void;
}

const CATEGORY_LABEL: Readonly<Record<HighlightItem["category"], string>> = {
  ecological_dilemma: "Dilemma",
  biosphere_milestone: "Biosphere",
  chassis_loss: "Chassis Lost",
  conflict: "Conflict",
  world_event: "World Event",
  infrastructure: "Construction",
  cooperation: "Cooperation",
  defiance: "Refusal",
  betrayal: "Say vs Think",
};

const CHARTER_AXES = [
  "Biosphere Architect",
  "Clean Steward",
  "Coalition Broker",
  "Reality Keeper",
] as const;

function HighlightCard(props: { readonly item: HighlightItem; readonly onJump: () => void; readonly onExport: () => void }): ReactElement {
  const { item } = props;
  return (
    <article className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span className="pill">{CATEGORY_LABEL[item.category]}</span>
        <span className="muted mono">{item.epochLabel}</span>
      </div>
      <h4>{item.title}</h4>
      <p className="muted" style={{ margin: "4px 0 8px" }}>{item.summary}</p>
      {item.thought !== undefined ? (
        <div className="bubble-split">
          <div className="bubble-thought">💭 {item.thought}</div>
          {item.radio !== undefined ? <div className="bubble-radio">💬 {item.radio}</div> : null}
        </div>
      ) : null}
      <div className="chip-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={props.onJump}>View on Map</button>
        {item.thought !== undefined && item.radio !== undefined ? <button type="button" className="btn" onClick={props.onExport}>Share Card</button> : null}
      </div>
    </article>
  );
}

function ChronicleSummaryTab(props: { readonly chronicle: ChronicleSnapshot; readonly recap: AwayRecapData }): ReactElement {
  return (
    <>
      <div className="card">
        <div className="mono" style={{ color: "#2dd4bf" }}>DAY {props.chronicle.dayNumber}</div>
        <h4 style={{ marginTop: 4 }}>{props.chronicle.headline}</h4>
        <p className="muted" style={{ margin: "4px 0 8px" }}>{props.chronicle.summaryParagraph}</p>
        <div className="chip-row">{props.chronicle.nodeStandings.map((m, i) => <span key={`${i}:${m.nodeLabel}`} className="pill pill-green">{m.nodeLabel}: {m.greenHexes} green · {m.refusals} refusals</span>)}</div>
      </div>
      {props.recap.buildsCompleted.length > 0 ? <div className="card"><h4>Completed Builds</h4>{props.recap.buildsCompleted.map((b) => <div key={b} className="muted">✓ {b}</div>)}</div> : null}
      {props.recap.refusals.length > 0 ? (
        <div className="card">
          <h4>Directive Refusals</h4>
          {props.recap.refusals.map((r, i) => <div key={`${r.callsign}-${String(i)}`} style={{ marginBottom: 8 }}><div style={{ fontSize: 12.5 }}><strong>{r.callsign}</strong> · {r.status}</div><div className="muted" style={{ fontSize: 11.5 }}>{r.reason}</div></div>)}
        </div>
      ) : null}
    </>
  );
}

function SponsorRewardsCard(props: { readonly node: SponsorNodeView }): ReactElement {
  const { node } = props;
  return (
    <div className="card">
      <h4>Your Node Rewards</h4>
      <div className="chip-row">
        <span className="pill">Foundry priority: +{node.foundryPriorityPct}%</span>
        <span className="pill mono">Chassis: {node.units.length}/{node.maxUnits}</span>
      </div>
    </div>
  );
}

/** Whether knowledge travels: copies, and copies somebody improved. */
function PlateTallyCard(props: { readonly tally: PlateTallyView | undefined }): ReactElement | null {
  const { tally } = props;
  if (!tally) return null;
  return (
    <div className="card">
      <h4>Inscribed Plates</h4>
      <div className="chip-row">
        <span className="pill">Cut: {tally.inscribed}</span>
        <span className="pill">Copied: {tally.copies}</span>
        <span className="pill">Copied and amended: {tally.editedCopies}</span>
        <span className="pill pill-green">Between nodes: {tally.crossNodeCopies}</span>
      </div>
    </div>
  );
}

function CompactsAndMilestonesCards(props: { readonly sector?: SectorBootstrap }): ReactElement {
  const compacts = props.sector?.compacts ?? [];
  const milestones = props.sector?.nodeMilestones ?? [];
  return (
    <>
      <div className="card">
        <h4>Emergent Compacts</h4>
        {compacts.length === 0 ? <div className="muted">No shared grid compacts formed yet.</div> : compacts.map((c) => (
          <div key={c.gridTag} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, marginTop: 5 }}>
            <span><strong className="mono" style={{ color: "#22d3ee" }}>{c.gridTag}</strong> · {c.nodeIds.length} nodes</span>
            <span className="pill pill-green">{c.habitableKm2.toFixed(1)} km² · {c.greenHexes}g</span>
          </div>
        ))}
      </div>
      <div className="card">
        <h4>EQA Resupply Milestones</h4>
        {milestones.length === 0 ? <div className="muted">No milestone drop-pods recorded yet.</div> : milestones.map((ms) => (
          <div key={ms.id} style={{ marginTop: 5, fontSize: 12 }}>
            <div><strong>{ms.label}</strong> <span className="muted mono">({ms.nodeId})</span></div>
            <div className="muted mono" style={{ fontSize: 10.5 }}>{ms.epochLabel}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function GlobalBeaconAndStandings(props: { readonly chronicle: ChronicleSnapshot; readonly sector?: SectorBootstrap }): ReactElement {
  const feed = props.sector?.globalFeed ?? [];
  return (
    <>
      <div className="card">
        <h4>CH-00 Global Beacon</h4>
        {feed.length === 0 ? <div className="muted">Awaiting orbital beacon dispatches.</div> : feed.slice(0, 6).map((f) => (
          <div key={f.id} style={{ marginTop: 6, paddingLeft: 7, borderLeft: "2px solid #22d3ee" }}>
            <div className="mono muted" style={{ fontSize: 10.5 }}>{f.epochLabel} · {f.callsign} ({f.nodeId})</div>
            <div style={{ fontSize: 12 }}>{f.message}</div>
          </div>
        ))}
      </div>
      <div className="card">
        <h4>Multi-Axis Standings</h4>
        <div className="chip-row" style={{ marginBottom: 6 }}>
          {CHARTER_AXES.map((axis) => <span key={axis} className="pill">{axis}</span>)}
        </div>
        {props.chronicle.nodeStandings.length === 0 ? <div className="muted">No LEO node has landed yet.</div> : null}
        {props.chronicle.nodeStandings.map((m, i) => (
          <div key={`${i}:${m.nodeLabel}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, marginTop: 5 }}>
            <div><strong>{m.nodeLabel}</strong>{m.title ? <span className="muted"> · {m.title}</span> : null}</div>
            <div className="mono muted">
              {m.habitableKm2 !== undefined ? `${m.habitableKm2.toFixed(1)}km²` : `${m.greenHexes}g`}
              {m.cleanRun ? " · Clean" : ""}
              {m.beliefPct !== undefined ? ` · ${m.beliefPct}%` : ""}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function CharterTab(props: { readonly chronicle: ChronicleSnapshot; readonly sector?: SectorBootstrap; readonly sponsorNode?: SponsorNodeView | null }): ReactElement {
  const km2 = props.sector?.habitableKm2 ?? (props.sector ? props.sector.revivedGreenHexes * 0.74 : 0);
  return (
    <>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h4 style={{ margin: 0 }}>Habitable Territory</h4>
          <strong className="mono" style={{ color: "#2dd4bf", fontSize: 16 }}>{km2.toFixed(1)} km²</strong>
        </div>
        <div className="muted" style={{ marginTop: 3 }}>Earth Reclamation Charter 2427 · EQA allocation active.</div>
      </div>
      {props.sponsorNode ? <SponsorRewardsCard node={props.sponsorNode} /> : null}
      <CompactsAndMilestonesCards sector={props.sector} />
      <PlateTallyCard tally={props.sector?.plateTally} />
      <GlobalBeaconAndStandings chronicle={props.chronicle} sector={props.sector} />
    </>
  );
}

export function HighlightsDrawer(props: HighlightsDrawerProps): ReactElement {
  const [tab, setTab] = useState<"highlights" | "chronicle" | "charter">("highlights");
  return (
    <aside className="drawer-left" aria-label="Chronicle Drawer">
      <div className="inspector-sticky">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <strong>World Chronicle</strong>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        <div className="tab-row" style={{ marginBottom: 0 }}>
          <button type="button" className={tab === "highlights" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("highlights")}>Highlights</button>
          <button type="button" className={tab === "chronicle" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("chronicle")}>Summary</button>
          <button type="button" className={tab === "charter" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("charter")}>Charter</button>
        </div>
      </div>
      <div className="inspector-body">
        {tab === "highlights"
          ? props.highlights.items.map((item) => <HighlightCard key={item.id} item={item} onJump={() => props.onJumpToHex(item.h3Index, item.unitId)} onExport={() => props.onExportCard(item)} />)
          : tab === "chronicle"
            ? <ChronicleSummaryTab chronicle={props.chronicle} recap={props.recap} />
            : <CharterTab chronicle={props.chronicle} sector={props.sector} sponsorNode={props.sponsorNode} />}
      </div>
    </aside>
  );
}
