/** What a robot is up against, as somebody would say it, and how long that leaves in the viewer's own time. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";
import { humanizeAgentText } from "../display-format.js";
import type { IconName } from "../icons.js";
import type { UnitView } from "../types.js";
import { realWait } from "../visits.js";
import { Icon } from "./Icon.js";

const ICONS: Readonly<Record<string, IconName>> = { no_power: "unpowered", in_fog: "wind", cannot_reach: "battery", fog_ahead: "wind", low_power: "battery", worn_hull: "shield" };

export function Plight(props: { readonly unit: Pick<UnitView, "callsign" | "plight">; readonly epochMin: number; readonly className?: string }): ReactElement | null {
  const { plight, callsign } = props.unit;
  if (!plight) return null;
  const leftMin = plight.untilMin === undefined ? 0 : plight.untilMin - props.epochMin;
  return (
    <div className={cn("flex gap-2 rounded-[9px] border border-amber/45 bg-[rgba(120,70,8,0.22)] px-[11px] py-[9px] text-f14 leading-[1.45]", props.className)}>
      <span className="mt-0.5 text-warn"><Icon name={ICONS[plight.kind] ?? "alert"} size={15} /></span>
      <p><strong>{callsign}</strong> {humanizeAgentText(plight.text)}.{leftMin > 0 ? <span className="text-warn"> For you that is {realWait(leftMin)}.</span> : null}</p>
    </div>
  );
}
