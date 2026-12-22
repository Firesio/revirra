import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Chips } from "../../ui/card.tsx";
import { Popover } from "../../ui/popover.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import { Icon } from "./Icon.js";

export type LocalAction = "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry";

const LOCAL_ACTIONS: readonly { readonly id: LocalAction; readonly label: string }[] = [
  { id: "advance_15m", label: "+15 min" }, { id: "advance_1h", label: "+1 h" }, { id: "acid_dust_front", label: "Dust storm" },
  { id: "acid_monsoon", label: "Monsoon" }, { id: "orbital_debris_reentry", label: "Debris" },
];

const EVENTS_ID = "local-events";

/** Only on a developer's own machine. */
function LocalEvents(props: { readonly onAction: (action: LocalAction) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={open ? "active" : "default"} className="phone:hidden" popoverTarget={EVENTS_ID}><Icon name="bolt" size={14} />Events</Button>
      <Popover id={EVENTS_ID} label="World events (local only)" className="top-[54px] right-3" onToggle={setOpen}>
        <Chips>{LOCAL_ACTIONS.map((a) => <Button key={a.id} popoverTarget={EVENTS_ID} popoverTargetAction="hide" onClick={() => { props.onAction(a.id); }}>{a.label}</Button>)}</Chips>
      </Popover>
    </>
  );
}

export function TopActions(props: {
  readonly showChronicle: boolean; readonly isLocal: boolean;
  readonly onToggleChronicle: () => void; readonly onConnect: () => void; readonly onLocalAction: (action: LocalAction) => void;
}): ReactElement {
  return (
    <div className="fixed top-3 right-3 z-20 flex items-center gap-1.5 phone:top-2 phone:right-2">
      {props.isLocal ? <LocalEvents onAction={props.onLocalAction} /> : null}
      <Tooltip text="Chronicle (H)" place="below"><Button variant={props.showChronicle ? "active" : "default"} aria-label="Chronicle" aria-pressed={props.showChronicle} onClick={props.onToggleChronicle}><Icon name="log" size={15} /><span className="phone:hidden">Chronicle</span></Button></Tooltip>
      <Button variant="primary" data-join="" onClick={props.onConnect}>Join</Button>
    </div>
  );
}
