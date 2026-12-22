/** Where on Earth the view is, and what time and weather it is there. */

import type { ReactElement } from "react";
import type { Camera } from "../camera.js";
import { formatWeather } from "../display-format.js";
import { clockAt, dayNumber, headingFor } from "../heading.js";
import type { Names } from "../place-names.js";
import { dayPartAt, solarClock } from "../sun.js";
import type { WeatherKind } from "../types.js";
import type { StreamStatus } from "../world-client.js";
import { Icon } from "./Icon.js";

export interface PlaceHeadingProps {
  readonly camera: Camera;
  readonly names: Names;
  readonly epochMin: number;
  readonly weather: WeatherKind;
  readonly streamStatus: StreamStatus;
  /** Whether the middle of the view is land, once that is known. */
  readonly isLand: boolean | undefined;
  readonly onAbout: () => void;
  readonly onEarth: () => void;
  readonly onRegion: () => void;
}

export function PlaceHeading(props: PlaceHeadingProps): ReactElement {
  const { camera, epochMin, weather } = props;
  const { region, place } = headingFor(props.names, camera, props.isLand);
  const live = props.streamStatus === "live";
  return (
    <header className="heading">
      <nav className="crumbs" aria-label="Where you are">
        <button type="button" className="crumb brand" title="What is this?" onClick={props.onAbout}>Revirra</button>
        <button type="button" className={region ? "crumb" : "crumb here"} aria-label="Earth" onClick={props.onEarth}><Icon name="earth" size={15} /><span className={region ? "wide-only" : ""}>Earth</span></button>
        {region ? <button type="button" className={place ? "crumb wide-only" : "crumb here"} onClick={props.onRegion}>{region}</button> : null}
        {place ? <span className="crumb here">{place}</span> : null}
      </nav>
      <div className="conditions">
        <span className={live ? "live-dot" : "live-dot warn"} title={live ? "Live" : "Reconnecting"} />
        <span title="World time, the same everywhere. Stories use it too.">Day {dayNumber(epochMin)}, {clockAt(epochMin)}</span>
        {region ? <span title="By the sun, at this spot">{dayPartAt(epochMin, camera)} here, {solarClock(epochMin, camera.lon)}</span> : null}
        {weather === "clear" ? null : <span className="sev-warn">{formatWeather(weather)}</span>}
        {live ? null : <span className="sev-warn">Reconnecting</span>}
      </div>
    </header>
  );
}
