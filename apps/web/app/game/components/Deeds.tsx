/** What a robot really did after it had spoken: the words above, the deeds below. */

import type { ReactElement } from "react";
import { MUTED } from "../../ui/card.tsx";
import { clockOf, humanizeAgentText } from "../display-format.js";
import type { DeedView } from "../types.js";
import { Icon } from "./Icon.js";

export function Deeds(props: { readonly deeds: readonly DeedView[] }): ReactElement {
  return (
    <span className="mt-1 flex flex-col gap-0.5">
      {props.deeds.map((d) => <span key={`${d.epochLabel}${d.text}`} className="flex gap-1.5 text-f14 text-[#cbd5e1]"><span className="mt-1 text-teal"><Icon name="arrow" size={13} /></span><span>Then: {humanizeAgentText(d.text)} <span className={MUTED}>{clockOf(d.epochLabel)}</span></span></span>)}
    </span>
  );
}
