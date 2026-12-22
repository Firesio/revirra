import type { ReactElement } from "react";
import { ICON_GRID, ICON_STROKE, type IconName, iconPath } from "../icons.js";

/** The HUD side of the shared icon set. Decorative: the text next to it, or the button's label, carries the meaning. */
export function Icon(props: { readonly name: IconName; readonly size?: number; readonly color?: string }): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg className="inline-block shrink-0 align-[-0.15em]" width={size} height={size} viewBox={`0 0 ${String(ICON_GRID)} ${String(ICON_GRID)}`} fill="none" stroke="currentColor" strokeWidth={ICON_STROKE} strokeLinecap="round" strokeLinejoin="round" style={props.color ? { color: props.color } : undefined} aria-hidden="true">
      <path d={iconPath(props.name)} />
    </svg>
  );
}
