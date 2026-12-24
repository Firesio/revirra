/** The viewer's own robots and those they follow. Everybody else is in the Chronicle. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { Meter } from "../../ui/meter.tsx";
import type { Followed } from "../follows.js";
import { spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { UnitView } from "../types.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { Icon } from "./Icon.js";

function RobotCard(props: { readonly unit: UnitView; readonly selected: boolean; readonly onSelect: () => void }): ReactElement {
  const { unit } = props;
  const battery = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const status = resolveUnitStatus(unit);
  return (
    <button type="button" className={cn("flex w-[5.7rem] flex-none cursor-pointer flex-col items-center gap-[3px] rounded-lg border p-1", props.selected ? "border-[#fde047]" : "border-transparent hover:border-teal")} aria-current={props.selected ? "true" : undefined} onClick={props.onSelect} aria-label={`${unit.callsign}, ${status.label}, battery ${String(battery)}%`}>
      <span className="relative grid size-11 place-items-center rounded-md border-[1.5px] bg-[#060a10]" style={{ borderColor: unit.color }}>
        <img src={spriteUrl(unitSpriteKey(unit.loadout))} alt="" width={40} height={40} className="object-contain" />
        {status.quiet ? null : <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full border-[1.5px]" style={{ background: status.bg, borderColor: status.border, color: status.textColor }}><Icon name={status.icon} size={12} /></span>}
      </span>
      <span className="max-w-full truncate text-f13 leading-[1.3] font-bold">{unit.callsign}</span>
      <Meter thin pct={battery} warn={battery < 22} />
    </button>
  );
}

interface Group {
  readonly label: string;
  readonly button: ReactElement;
  readonly units: readonly UnitView[];
}

function GroupView(props: Group & Pick<FleetBarProps, "selectedId" | "onSelect">): ReactElement {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-1 pb-0.5"><span className="text-f12 font-bold whitespace-nowrap text-muted">{props.label}</span>{props.button}</div>
      <div className="flex gap-[5px]">{props.units.map((u) => <RobotCard key={u.unitId} unit={u} selected={u.unitId === props.selectedId} onSelect={() => { props.onSelect(u); }} />)}</div>
    </div>
  );
}

export interface FleetBarProps {
  /** There is something to come home to, even when every robot is lost. */
  readonly hasHome: boolean; readonly onHome: () => void;
  /** Robots this browser follows, also those that were lost since. */
  readonly followed: readonly Followed[]; readonly onFollowing: () => void;
  readonly units: readonly UnitView[]; readonly ownedIds: readonly string[]; readonly selectedId: string | null; readonly onSelect: (unit: UnitView) => void;
}

export function FleetBar(props: FleetBarProps): ReactElement | null {
  const { units, ownedIds, followed, selectedId, onSelect } = props;
  const own = units.filter((u) => ownedIds.includes(u.unitId));
  const others = units.filter((u) => !ownedIds.includes(u.unitId) && followed.some((f) => f.unitId === u.unitId));
  const hasOwn = own.length > 0 || props.hasHome;
  if (!hasOwn && followed.length === 0) return null;
  return (
    <nav className="flex min-w-0 gap-3 overflow-x-auto rounded-[11px] border border-edge bg-panel p-[5px] shadow-hud select-none [scrollbar-color:#475569_transparent] [scrollbar-width:thin] short:hidden" aria-label="Your robots">
      {hasOwn ? <GroupView label="Yours" units={own} selectedId={selectedId} onSelect={onSelect} button={<Button size="mini" data-home="" onClick={props.onHome}><Icon name="house" size={13} />Home</Button>} /> : null}
      {followed.length > 0 ? <GroupView label="You follow" units={others} selectedId={selectedId} onSelect={onSelect} button={<Button size="mini" data-following="" onClick={props.onFollowing}><Icon name="eye" size={13} />What happened</Button>} /> : null}
    </nav>
  );
}
