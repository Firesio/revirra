/** The viewer's own robots. Everybody else is in the Chronicle. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { Meter } from "../../ui/meter.tsx";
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

export function FleetBar(props: {
  /** There is something to come home to, even when every robot is lost. */
  readonly hasHome: boolean; readonly onHome: () => void;
  readonly units: readonly UnitView[]; readonly ownedIds: readonly string[]; readonly selectedId: string | null; readonly onSelect: (unit: UnitView) => void;
}): ReactElement | null {
  const own = props.units.filter((u) => props.ownedIds.includes(u.unitId));
  if (own.length === 0 && !props.hasHome) return null;
  return (
    <nav className="min-w-0 overflow-x-auto rounded-[11px] border border-edge bg-panel p-[5px] shadow-hud select-none [scrollbar-color:#475569_transparent] [scrollbar-width:thin] short:hidden" aria-label="Your robots">
      <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
        <span className="text-f12 font-bold text-muted">Yours</span>
        <Button size="mini" data-home="" onClick={props.onHome}><Icon name="house" size={13} />Home</Button>
      </div>
      <div className="flex gap-[5px]">{own.map((u) => <RobotCard key={u.unitId} unit={u} selected={u.unitId === props.selectedId} onSelect={() => { props.onSelect(u); }} />)}</div>
    </nav>
  );
}
