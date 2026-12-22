import type { ReactElement } from "react";
import { cn } from "./cn.ts";

/** A bar filled to `pct`. Decorative: the number or label beside it carries the value. */
export function Meter(props: { readonly pct: number; readonly warn?: boolean; readonly thin?: boolean; readonly className?: string }): ReactElement {
  return (
    <span className={cn("block overflow-hidden rounded-sm bg-[rgba(30,41,59,0.85)]", props.thin === true ? "h-1 w-full" : "h-[7px]", props.className ?? (props.thin === true ? "" : "mt-[3px]"))}>
      <span className={cn("block h-full transition-[width] duration-[260ms]", props.warn === true ? "bg-amber" : "bg-teal")} style={{ width: `${String(props.pct)}%` }} />
    </span>
  );
}
