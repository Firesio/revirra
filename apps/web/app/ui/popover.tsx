/**
 * A small box opened by a button with `popoverTarget`, on the browser's own popover: Esc or a press outside
 * closes it and the focus goes back. No script for it, and it is placed by CSS.
 */

import type { ReactElement, ReactNode } from "react";
import { cn } from "./cn.ts";

export function Popover(props: { readonly id: string; readonly label: string; readonly className: string; readonly onToggle: (open: boolean) => void; readonly children: ReactNode }): ReactElement {
  return (
    <div id={props.id} popover="auto" role="dialog" aria-label={props.label} onToggle={(e) => { props.onToggle(e.newState === "open"); }}
      className={cn("fixed inset-auto m-0 w-72 overflow-y-auto rounded-[10px] border border-line bg-solid p-2.5 text-ink shadow-hud select-none", props.className)}>
      {props.children}
    </div>
  );
}
