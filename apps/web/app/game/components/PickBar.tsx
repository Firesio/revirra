/** Shown while the viewer picks a spot on the globe: says what to do, then what was picked. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Chips } from "../../ui/card.tsx";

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
    <div className="fixed top-[70px] left-1/2 z-41 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-3.5 gap-y-2 rounded-xl border border-line bg-solid px-3.5 py-2.5 text-f14 shadow-hud" role="status">
      <span className="min-w-[min(20rem,70vw)]">{props.isSea ? "That is open sea. Tap somewhere on land." : props.spot ?? ask}</span>
      <Chips>
        <Button onClick={props.onCancel}>Cancel</Button>
        <Button variant="primary" disabled={props.spot === null || props.isSea} onClick={props.onConfirm}>{props.purpose === "landing" ? "Use this spot" : "Send it there"}</Button>
      </Chips>
    </div>
  );
}
