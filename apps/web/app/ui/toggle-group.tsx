/** One of a few choices, as a radio group. */

import { Item, Root } from "@radix-ui/react-toggle-group";
import type { ReactElement } from "react";
import { cn } from "./cn.ts";
import { type Option, SEGMENT, SEGMENT_ROW } from "./segmented.ts";

export function ToggleGroup<T extends string>(props: { readonly label: string; readonly options: readonly Option<T>[]; readonly value: T; readonly onChange: (next: T) => void; readonly className?: string }): ReactElement {
  return (
    <Root type="single" className={cn(SEGMENT_ROW, props.className)} aria-label={props.label} value={props.value} onValueChange={(next) => { const found = props.options.find((o) => o.id === next); if (found) props.onChange(found.id); }}>
      {props.options.map((o) => <Item key={o.id} value={o.id} className={SEGMENT}>{o.label}</Item>)}
    </Root>
  );
}
