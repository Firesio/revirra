import { useState, type ReactElement } from "react";
import { clockOf, humanizeAgentText } from "../display-format.js";
import type { TickerItem } from "../types.js";
import { Icon } from "./Icon.js";

/** Who spoke, then the words: `CALLSIGN: message` on the wire. */
function RadioLine(props: { readonly text: string }): ReactElement {
  const split = props.text.indexOf(": ");
  const words = split > 0 ? props.text.slice(split + 2) : props.text;
  return <>{split > 0 ? <strong>{props.text.slice(0, split)}</strong> : null} {humanizeAgentText(words)}</>;
}

export function LiveTicker(props: { readonly items: readonly TickerItem[]; readonly onSelectHex: (h3Index: string) => void }): ReactElement | null {
  // Starts folded where the roster and the feed would share a small screen (`styles.css`).
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 1240);
  if (props.items.length === 0) return null;
  if (collapsed) return <button type="button" className="btn ticker" onClick={() => setCollapsed(false)}><Icon name="antenna" size={14} />Radio ({props.items.length})</button>;
  return (
    <section className="ticker whisper-box" aria-label="Live Radio Feed">
      <div className="row-between">
        <span className="section-title"><Icon name="antenna" size={13} />Radio</span>
        <button type="button" className="mini-btn" onClick={() => setCollapsed(true)}>Hide</button>
      </div>
      {props.items.slice(0, 2).map((item) => (
        <button key={item.id} type="button" className="whisper-row" title="Show on the map" onClick={() => props.onSelectHex(item.h3Index)}>
          <span className="muted">{clockOf(item.epochLabel)}</span>
          <span className={`whisper-text sev-${item.severity}`}><RadioLine text={item.text} /></span>
        </button>
      ))}
    </section>
  );
}
