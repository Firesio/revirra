/** Where on Earth the view is, and what time and weather it is there. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";
import { Tooltip } from "../../ui/tooltip.tsx";
import type { Camera } from "../camera.js";
import { formatWeather } from "../display-format.js";
import { clockAt, dayNumber, headingFor } from "../heading.js";
import type { Names } from "../place-names.js";
import { dayPartAt, solarClock } from "../sun.js";
import type { FrontView } from "../types.js";
import type { StreamStatus } from "../world-client.js";
import { Icon } from "./Icon.js";

export interface PlaceHeadingProps {
  readonly camera: Camera;
  readonly names: Names;
  readonly epochMin: number;
  readonly weather: FrontView["kind"];
  readonly streamStatus: StreamStatus;
  /** Whether the middle of the view is land, once that is known. */
  readonly isLand: boolean | undefined;
  readonly onAbout: () => void;
  readonly onEarth: () => void;
  readonly onRegion: () => void;
}

const CRUMB = "flex min-w-0 items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-f14 whitespace-nowrap not-first:before:mr-1.5 not-first:before:font-normal not-first:before:text-muted not-first:before:content-['›']";
const LINK = cn(CRUMB, "cursor-pointer hover:bg-teal/14 phone:min-h-10 phone:min-w-10");
const HERE = "shrink overflow-hidden font-bold text-ink";
const UP = "shrink-0 font-semibold text-muted hover:text-ink";
const WARN = "text-warn";

export function PlaceHeading(props: PlaceHeadingProps): ReactElement {
  const { camera, epochMin, weather } = props;
  const { region, place } = headingFor(props.names, camera, props.isLand);
  const live = props.streamStatus === "live";
  return (
    <header className="fixed top-3 left-3 z-20 flex max-w-[calc(100vw-360px)] flex-col items-start gap-1.5 select-none phone:top-2 phone:left-2 phone:max-w-[calc(100vw-128px)]">
      <nav className="inline-flex max-w-full items-center rounded-[10px] border border-edge bg-panel p-[3px] shadow-hud" aria-label="Where you are">
        <Tooltip text="What is this?" place="below" className="left-0 right-auto!"><button type="button" className={cn(LINK, "shrink-0")} aria-label="Revirra" onClick={props.onAbout}><img src="/logo.webp" alt="Revirra" width={83} height={24} className="h-[18px] w-auto" /></button></Tooltip>
        <button type="button" className={cn(LINK, region ? UP : HERE)} aria-label="Earth" onClick={props.onEarth}><Icon name="earth" size={15} /><span className={region ? "phone:hidden" : ""}>Earth</span></button>
        {region ? <button type="button" className={cn(LINK, place ? cn(UP, "phone:hidden") : HERE)} onClick={props.onRegion}>{region}</button> : null}
        {place ? <span className={cn(CRUMB, HERE, "block truncate")}>{place}</span> : null}
      </nav>
      <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-[3px] px-1.5 text-f13 font-semibold text-[#cbd5e1] tabular-nums [text-shadow:0_1px_3px_#000,0_0_8px_#000]">
        <span className={cn("inline-block size-[7px] rounded-full", live ? "bg-teal shadow-[0_0_10px_var(--color-teal)]" : "bg-amber shadow-[0_0_10px_var(--color-amber)]")} title={live ? "Live" : "Reconnecting"} />
        <span title="World time, the same everywhere. Stories use it too.">Day {dayNumber(epochMin)}, {clockAt(epochMin)}</span>
        {region ? <span title="By the sun, at this spot">{dayPartAt(epochMin, camera)} here, {solarClock(epochMin, camera.lon)}</span> : null}
        {weather === "clear" ? null : <span className={WARN}>{formatWeather(weather)}</span>}
        {live ? null : <span className={WARN}>Reconnecting</span>}
      </div>
    </header>
  );
}
