/** A link can outlive its robot. Said calmly, with the way back to everybody else. */

import type { ReactElement } from "react";
import { MUTED } from "../../ui/card.tsx";
import { CloseButton } from "./CloseButton.js";
import { SidePanel } from "./SidePanel.js";

export function UnknownRobot(props: { readonly onClose: () => void }): ReactElement {
  return (
    <SidePanel label="Robot" headClass="flex items-center justify-between gap-2" head={<><strong className="text-f16">No such robot here</strong><CloseButton onClose={props.onClose} /></>}>
      <p className={MUTED} role="status">It is not on the ground. It may have been lost, or the link is old. Every robot that is down here is in the Chronicle.</p>
    </SidePanel>
  );
}
