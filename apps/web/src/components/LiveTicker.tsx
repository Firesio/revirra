import type { ReactElement } from "react";
import type { TickerItem } from "../types.js";

export interface LiveTickerProps {
  readonly items: readonly TickerItem[];
  readonly onSelectHex: (h3Index: string) => void;
}

export function LiveTicker(props: LiveTickerProps): ReactElement {
  return (
    <section className="ticker-box" aria-label="Live Event Ticker">
      <div className="mono muted" style={{ marginBottom: 4 }}>LIVE SECTOR TICKER (click to pan)</div>
      {props.items.slice(0, 4).map((item) => (
        <button
          key={item.id}
          type="button"
          className="ticker-row"
          onClick={() => props.onSelectHex(item.h3Index)}
        >
          <span className="ticker-time">{item.epochLabel}</span>
          <span className={`sev-${item.severity}`}>{item.text}</span>
        </button>
      ))}
    </section>
  );
}
