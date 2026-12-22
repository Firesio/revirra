/** Radix tabs: arrow keys move between them, and each panel is named by its tab. */

import { Content, List, Root, Trigger } from "@radix-ui/react-tabs";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { cn } from "./cn.ts";
import { type Option, SEGMENT, SEGMENT_ROW } from "./segmented.ts";

export function Tabs<T extends string>(props: { readonly options: readonly Option<T>[]; readonly value: T; readonly onChange: (next: T) => void; readonly children: ReactNode; readonly className?: string }): ReactElement {
  return (
    <Root className={props.className} value={props.value} onValueChange={(next) => { const found = props.options.find((o) => o.id === next); if (found) props.onChange(found.id); }}>
      {props.children}
    </Root>
  );
}

export function TabList(props: { readonly label: string; readonly options: readonly Option<string>[]; readonly className?: string }): ReactElement {
  return (
    <List className={cn(SEGMENT_ROW, props.className)} aria-label={props.label}>
      {props.options.map((o) => <Trigger key={o.id} value={o.id} className={SEGMENT}>{o.label}</Trigger>)}
    </List>
  );
}

export function TabPanel(props: ComponentProps<typeof Content>): ReactElement {
  return <Content tabIndex={-1} {...props} />;
}
