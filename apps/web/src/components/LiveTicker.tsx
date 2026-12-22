import { useState, type ReactElement } from "react";
import { humanizeAgentText } from "../display-format.js";
import type { TickerItem } from "../types.js";

export interface LiveTickerProps {
  readonly items: readonly TickerItem[];
  readonly onSelectHex: (h3Index: string) => void;
}

export function LiveTicker(props: LiveTickerProps): ReactElement {
  const [collapsed, setCollapsed] = useState(false);
  if (props.items.length === 0) return <></>;
  if (collapsed) {
    return (
      <button type="button" className="btn" style={{ position: "fixed", left: 12, bottom: 14, zIndex: 16 }} onClick={() => setCollapsed(false)}>
        📻 Radio ({props.items.length})
      </button>
    );
  }
  return (
    <section className="whisper-box" aria-label="Live Radio Feed">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
        <span className="muted" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em" }}>RADIO WHISPERS</span>
        <button type="button" className="crumb-btn" style={{ padding: "1px 6px", fontSize: 11 }} onClick={() => setCollapsed(true)}>Hide</button>
      </div>
      {props.items.slice(0, 2).map((item) => (
        <button key={item.id} type="button" className="whisper-row" onClick={() => props.onSelectHex(item.h3Index)}>
          <span className="mono muted">{item.epochLabel}</span>
          <span className={`whisper-text sev-${item.severity}`}>{humanizeAgentText(item.text)}</span>
        </button>
      ))}
    </section>
  );
}
