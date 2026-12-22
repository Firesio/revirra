import type { ReactElement } from "react";
import { type IconName, type IconShape, ICONS } from "../icons.js";

/** The HUD side of the shared icon set. Decorative: the text next to it, or the button's label, carries the meaning. */
export function Icon(props: { readonly name: IconName; readonly size?: number; readonly color?: string }): ReactElement {
  const shape: IconShape = ICONS[props.name];
  const size = props.size ?? 16;
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={props.color ? { color: props.color } : undefined} aria-hidden="true">
      {shape.stroke ? <path d={shape.stroke} /> : null}
      {shape.solid ? <path d={shape.solid} fill="currentColor" stroke="none" /> : null}
      {shape.rings?.map(([cx, cy, r]) => <circle key={`${String(cx)}-${String(cy)}-${String(r)}`} cx={cx} cy={cy} r={r} />)}
      {shape.dots?.map(([cx, cy, r]) => <circle key={`${String(cx)}-${String(cy)}-${String(r)}`} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />)}
    </svg>
  );
}
