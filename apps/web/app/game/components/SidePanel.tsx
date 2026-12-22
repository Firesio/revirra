/** The panel beside the map: a column on the right, a sheet at the bottom on a phone. */

import type { ReactElement, ReactNode } from "react";
import { cn } from "../../ui/cn.ts";

export function SidePanel(props: { readonly label: string; readonly head: ReactNode; readonly headClass?: string; readonly children?: ReactNode }): ReactElement {
  return (
    <aside aria-label={props.label} className="fixed top-[60px] right-3 z-22 flex max-h-[calc(100vh-74px)] w-96 flex-col overflow-hidden rounded-xl border border-line bg-panel text-f14 leading-[1.4] shadow-hud in-data-picking:hidden phone:top-auto phone:right-0 phone:bottom-0 phone:left-0 phone:max-h-[56vh] phone:w-auto phone:rounded-t-[14px] phone:rounded-b-none phone:bg-solid phone:pb-[env(safe-area-inset-bottom)] short:top-1.5 short:right-2 short:bottom-auto short:left-auto short:max-h-[calc(100vh-12px)] short:w-[min(360px,48vw)] short:rounded-xl short:pb-0">
      <div className={cn("shrink-0 border-b border-edge bg-[rgba(8,12,18,0.96)] px-3.5 pt-3 pb-2", props.headClass)}>{props.head}</div>
      {props.children === undefined ? null : <div className="min-h-0 shrink grow-0 basis-auto overflow-y-auto px-3.5 pt-2.5 pb-3.5">{props.children}</div>}
    </aside>
  );
}
