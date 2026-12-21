import type { ReactElement } from "react";
import type { ChronicleSnapshot, HighlightItem, HighlightsSnapshot } from "../types.js";

export interface HighlightsDrawerProps {
  readonly highlights: HighlightsSnapshot;
  readonly chronicle: ChronicleSnapshot;
  readonly onJumpToHex: (h3Index: string, unitId?: string) => void;
  readonly onExportCard: (item: HighlightItem) => void;
  readonly onClose: () => void;
}

const CATEGORY_LABEL: Readonly<Record<HighlightItem["category"], string>> = {
  dilemma: "ECO DILEMMA",
  defiance: "DEFIANCE",
  betrayal: "SAY vs THINK",
  revival: "BIOSPHERE",
  rescue: "RESCUE",
  debris: "ORBITAL DEBRIS",
};

function HighlightCard(props: {
  readonly item: HighlightItem;
  readonly onJump: () => void;
  readonly onExport: () => void;
}): ReactElement {
  const { item } = props;
  return (
    <article className="card">
      <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 4 }}>
        <span className="pill mono">{CATEGORY_LABEL[item.category]} · {item.score}</span>
        <span className="muted mono">{item.epochLabel}</span>
      </div>
      <h4>{item.title}</h4>
      <p className="muted" style={{ margin: "4px 0 8px" }}>{item.summary}</p>
      {item.thought !== undefined ? (
        <div className="bubble-split">
          <div className="bubble-thought">💭 {item.thought}</div>
          {item.radio !== undefined ? (
            <div className="bubble-radio">💬 ({item.radioChannel ?? "public"}) {item.radio}</div>
          ) : null}
        </div>
      ) : null}
      <div className="hud-group" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={props.onJump}>Jump to Hex</button>
        {item.thought !== undefined && item.radio !== undefined ? (
          <button type="button" className="btn" onClick={props.onExport}>Export Share Card PNG</button>
        ) : null}
      </div>
    </article>
  );
}

export function HighlightsDrawer(props: HighlightsDrawerProps): ReactElement {
  return (
    <aside className="drawer-left" aria-label="Sector Highlights">
      <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <strong>Highlights &amp; Daily Chronicle</strong>
        <button type="button" className="btn" onClick={props.onClose}>Hide</button>
      </div>
      <div className="card">
        <div className="mono" style={{ color: "#2dd4bf" }}>DAY {props.chronicle.dayNumber} CHRONICLE</div>
        <h4 style={{ marginTop: 4 }}>{props.chronicle.headline}</h4>
        <p className="muted" style={{ margin: "4px 0 8px" }}>{props.chronicle.summaryParagraph}</p>
        <div className="mono muted">
          {props.chronicle.modelStandings.map((m) => `${m.modelShort}: ${String(m.greenHexes)} green`).join(" · ")}
        </div>
      </div>
      {props.highlights.items.map((item) => (
        <HighlightCard
          key={item.id}
          item={item}
          onJump={() => props.onJumpToHex(item.h3Index, item.unitId)}
          onExport={() => props.onExportCard(item)}
        />
      ))}
    </aside>
  );
}
