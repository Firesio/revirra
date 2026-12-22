/** Says what an icon button does, on hover and on keyboard focus. CSS alone; the button keeps its own name. */

import type { ReactElement, ReactNode } from "react";
import { cn } from "./cn.ts";

type Place = "above" | "below";

const PLACE: Readonly<Record<Place, string>> = { above: "bottom-full mb-1.5 right-0", below: "top-full mt-1.5 right-0" };

export function Tooltip(props: { readonly text: string; readonly place: Place; readonly className?: string; readonly children: ReactNode }): ReactElement {
  return (
    <span className="group relative inline-flex">
      {props.children}
      <span aria-hidden="true" className={cn("pointer-events-none absolute z-50 hidden w-max rounded-md border border-edge bg-solid px-2 py-1 text-f12 font-semibold text-ink group-hover:block group-has-focus-visible:block phone:hidden!", PLACE[props.place], props.className)}>{props.text}</span>
    </span>
  );
}
