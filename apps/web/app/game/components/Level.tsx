/** A named share with its bar. */

import type { ReactElement } from "react";
import { MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Meter } from "../../ui/meter.tsx";

/** `text` stands in for the bare percentage. */
export function Level(props: { readonly label: string; readonly share: number; readonly text?: string; readonly isWarning?: boolean }): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, props.share)) * 100);
  return (
    <div className="mt-1.5">
      <div className={cn(MUTED, "flex items-center justify-between gap-2")}><span>{props.label}</span><span>{props.text ?? `${String(pct)}%`}</span></div>
      <Meter pct={pct} warn={props.isWarning === true} />
    </div>
  );
}
