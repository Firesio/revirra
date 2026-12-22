import { lazy, Suspense, useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Popover } from "../../ui/popover.tsx";
import { Tooltip } from "../../ui/tooltip.tsx";
import { scaleBar } from "../heading.js";
import { Icon } from "./Icon.js";
import type { IconName } from "../icons.js";
import type { ViewSettings } from "./view-settings.js";

const SettingsPanel = lazy(() => import("./SettingsPanel.js").then((m) => ({ default: m.SettingsPanel })));

export interface CameraControlsProps {
  readonly touring: boolean;
  readonly kmPerPx: number;
  readonly hasMiniGlobe: boolean;
  readonly settings: ViewSettings;
  readonly onChangeSettings: (patch: Partial<ViewSettings>) => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onHome: () => void;
  readonly onEarth: () => void;
  readonly onToggleTour: () => void;
}

function Control(props: { readonly icon: IconName; readonly name: string; readonly hint?: string; readonly on?: boolean; readonly onClick: () => void }): ReactElement {
  return (
    <Tooltip text={props.hint ?? props.name} place="above">
      <Button size="icon" variant={props.on === true ? "active" : "default"} aria-label={props.name} aria-pressed={props.on} onClick={props.onClick}><Icon name={props.icon} /></Button>
    </Tooltip>
  );
}

const SETTINGS_ID = "view-settings";
/** Above the row of buttons; beside them where they stand in a column. */
const SETTINGS_PLACE = "right-3.5 bottom-[66px] max-h-[calc(100vh-78px)] in-data-panel:right-[410px] phone:top-[58px] phone:right-[64px] phone:bottom-auto short:top-[54px] short:right-[70px] short:bottom-auto short:max-h-[calc(100vh-62px)]";

/** What is inside is loaded when it is first opened. */
function Settings(props: CameraControlsProps): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip text="Settings" place="above">
        <Button size="icon" variant={open ? "active" : "default"} aria-label="Settings" popoverTarget={SETTINGS_ID}><Icon name="settings" /></Button>
      </Tooltip>
      <Popover id={SETTINGS_ID} label="Settings" className={SETTINGS_PLACE} onToggle={setOpen}>
        {open ? <Suspense fallback={null}><SettingsPanel settings={props.settings} onChange={props.onChangeSettings} /></Suspense> : null}
      </Popover>
    </>
  );
}

export function CameraControls(props: CameraControlsProps): ReactElement {
  const bar = scaleBar(props.kmPerPx, 110);
  return (
    <div className="fixed right-3.5 bottom-3.5 z-20 flex flex-col items-end gap-2 select-none in-data-panel:right-[410px] phone:top-[58px] phone:right-2 phone:bottom-auto phone:flex-col-reverse phone:in-data-panel:hidden short:top-[54px] short:bottom-auto">
      <div className="pointer-events-none flex flex-col items-end gap-0.5 text-f12 font-semibold text-[#e2e8f0] [text-shadow:0_1px_3px_#000] phone:hidden" role="img" aria-label={`Scale: ${bar.label}`}><span>{bar.label}</span><span className="h-[5px] border-[1.5px] border-t-0 border-[#e2e8f0] drop-shadow-[0_1px_2px_#000]" style={{ width: bar.px }} /></div>
      <div className="flex items-center gap-1 rounded-[10px] border border-edge bg-panel p-1 shadow-hud phone:flex-col short:flex-col short:gap-0">
        <Control icon="plus" name="Zoom in" onClick={props.onZoomIn} />
        <Control icon="minus" name="Zoom out" onClick={props.onZoomOut} />
        <Control icon="target" name="Back to the robots" hint="Back to the robots (R)" onClick={props.onHome} />
        <Control icon="camera" name="Guided tour" hint="Guided tour (Space)" on={props.touring} onClick={props.onToggleTour} />
        <Settings {...props} />
      </div>
      {/* The globe itself is drawn on the map (`ground-painter.ts`: the MINI constants). */}
      {props.hasMiniGlobe ? <button type="button" title="See the whole Earth" className="fixed right-3.5 bottom-[100px] size-[76px] cursor-pointer rounded-full in-data-panel:hidden phone:hidden" aria-label="See the whole Earth" onClick={props.onEarth} /> : null}
    </div>
  );
}
