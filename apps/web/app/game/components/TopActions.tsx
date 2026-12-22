import { useState, type ReactElement } from "react";
import { Icon } from "./Icon.js";

export type LocalAction = "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry";

const LOCAL_ACTIONS: readonly { readonly id: LocalAction; readonly label: string }[] = [
  { id: "advance_15m", label: "+15 min" }, { id: "advance_1h", label: "+1 h" }, { id: "acid_dust_front", label: "Dust storm" },
  { id: "acid_monsoon", label: "Monsoon" }, { id: "orbital_debris_reentry", label: "Debris" },
];

/** Only on a developer's own machine. */
function LocalEvents(props: { readonly onAction: (action: LocalAction) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div className="local-events">
      <button type="button" className={open ? "btn btn-active" : "btn"} onClick={() => { setOpen((v) => !v); }}><Icon name="bolt" size={14} />Events</button>
      {open ? <div className="popover-panel popover-down chip-row">{LOCAL_ACTIONS.map((a) => <button key={a.id} type="button" className="btn" onClick={() => { setOpen(false); props.onAction(a.id); }}>{a.label}</button>)}</div> : null}
    </div>
  );
}

export function TopActions(props: {
  readonly showChronicle: boolean; readonly isLocal: boolean;
  readonly onToggleChronicle: () => void; readonly onConnect: () => void; readonly onLocalAction: (action: LocalAction) => void;
}): ReactElement {
  return (
    <div className="top-actions">
      {props.isLocal ? <LocalEvents onAction={props.onLocalAction} /> : null}
      <button type="button" className={props.showChronicle ? "btn btn-active" : "btn"} aria-label="Chronicle" aria-pressed={props.showChronicle} title="Chronicle (H)" onClick={props.onToggleChronicle}><Icon name="log" size={15} /><span className="wide-only">Chronicle</span></button>
      <button type="button" className="btn btn-primary" onClick={props.onConnect}>Join</button>
    </div>
  );
}
