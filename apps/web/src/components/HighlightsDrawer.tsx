import { useState, type ReactElement } from "react";
import type { AwayRecapData, ChronicleSnapshot, HighlightItem, HighlightsSnapshot } from "../types.js";

export interface HighlightsDrawerProps {
  readonly highlights: HighlightsSnapshot;
  readonly chronicle: ChronicleSnapshot;
  readonly recap: AwayRecapData;
  readonly onJumpToHex: (h3Index: string, unitId?: string) => void;
  readonly onExportCard: (item: HighlightItem) => void;
  readonly onClose: () => void;
}

const CATEGORY_LABEL: Readonly<Record<HighlightItem["category"], string>> = {
  dilemma: "Dilemma",
  defiance: "Refusal",
  betrayal: "Say vs Think",
  revival: "Biosphere",
  rescue: "Rescue",
  debris: "Debris",
};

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
        <div className="chip-row">{props.chronicle.modelStandings.map((m) => <span key={m.modelShort} className="pill pill-green">{m.modelShort}: {m.greenHexes} green · {m.refusals} refusals</span>)}</div>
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

export function HighlightsDrawer(props: HighlightsDrawerProps): ReactElement {
  const [tab, setTab] = useState<"highlights" | "chronicle">("highlights");
  return (
    <aside className="drawer-left" aria-label="Chronicle Drawer">
      <div className="inspector-sticky">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <strong>World Chronicle</strong>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        <div className="tab-row two" style={{ marginBottom: 0 }}>
          <button type="button" className={tab === "highlights" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("highlights")}>Highlights</button>
          <button type="button" className={tab === "chronicle" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("chronicle")}>Day Summary</button>
        </div>
      </div>
      <div className="inspector-body">
        {tab === "highlights"
          ? props.highlights.items.map((item) => <HighlightCard key={item.id} item={item} onJump={() => props.onJumpToHex(item.h3Index, item.unitId)} onExport={() => props.onExportCard(item)} />)
          : <ChronicleSummaryTab chronicle={props.chronicle} recap={props.recap} />}
      </div>
    </aside>
  );
}
