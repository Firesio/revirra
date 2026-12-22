/** Shown while the viewer picks a spot on the globe: says what to do, then what was picked. */

import type { ReactElement } from "react";

export interface PickBarProps {
  readonly purpose: "landing" | "ping";
  /** The spot in words, once one was tapped. */
  readonly spot: string | null;
  readonly isSea: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function PickBar(props: PickBarProps): ReactElement {
  const ask = props.purpose === "landing" ? "Tap where the pod should come down. Drag and zoom to look around." : "Tap the place your robot should look at.";
  return (
    <div className="pick-bar" role="status">
      <span className="pick-spot">{props.isSea ? "That is open sea. Tap somewhere on land." : props.spot ?? ask}</span>
      <div className="chip-row">
        <button type="button" className="btn" onClick={props.onCancel}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={props.spot === null || props.isSea} onClick={props.onConfirm}>{props.purpose === "landing" ? "Use this spot" : "Send it there"}</button>
      </div>
    </div>
  );
}
