/** One thing that happened to a robot, with its own words, on the screens somebody finds on coming back. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { humanizeAgentText } from "../display-format.js";
import { spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { MomentView, UnitView } from "../types.js";
import { SOFT } from "./home-look.js";
import { HomeWords } from "./HomeWords.js";
import type { Moves } from "./use-moves.js";

/** `unit` is missing when it was lost since. */
export function MomentStory(props: { readonly moment: MomentView; readonly unit: UnitView | undefined; readonly moves: Moves }): ReactElement {
  const { moment: m, unit } = props;
  return (
    <li className="grid grid-cols-[84px_minmax(0,1fr)] gap-5 border-t border-[#283142] py-5 phone:grid-cols-[56px_minmax(0,1fr)] phone:gap-3.5">
      <div>{unit ? <img src={spriteUrl(unitSpriteKey(unit.loadout))} alt="" width={256} height={256} className="block h-auto w-full" /> : null}</div>
      <div className="flex flex-col items-start gap-1.5">
        <span className={cn(SOFT, "text-f14")}>{m.epochLabel}</span>
        <h3 className="text-[1.19rem] leading-[1.3] font-bold wrap-anywhere">{humanizeAgentText(m.title)}</h3>
        {m.before ? <HomeWords words={m.before} isBefore /> : null}
        {m.fact ? <p className="text-[#cbd5e1]">{humanizeAgentText(m.fact)}</p> : null}
        {m.words ? <HomeWords words={m.words} /> : null}
        <Button className="mt-1" onClick={() => { props.moves.showPoint({ lat: m.lat, lon: m.lon }); }}>Show on the map</Button>
      </div>
    </li>
  );
}
