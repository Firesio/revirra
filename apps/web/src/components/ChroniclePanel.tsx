/** The record of the world: its stories, its radio, everybody in it, and how the charter is going. */

import { useState, type ReactElement } from "react";
import { highlightIcon } from "../director.js";
import { clockOf, humanizeAgentText } from "../display-format.js";
import type { LatLon } from "../geo.js";
import type { HighlightItem, SponsorNodeView, TickerItem, UnitView, WorldView } from "../types.js";
import { jobText, resolveUnitStatus } from "../unit-status-badge.js";
import { CharterTab } from "./CharterTab.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { Tabs, type TabOption } from "./Tabs.js";
import { Speech, Thought } from "./UnitStory.js";

export interface ChroniclePanelProps {
  readonly world: WorldView;
  readonly node: SponsorNodeView | null;
  readonly onShowStory: (item: HighlightItem) => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onShare: (item: HighlightItem) => void;
  readonly describe: (at: LatLon) => string;
  readonly onClose: () => void;
}

const CATEGORY: Readonly<Record<HighlightItem["category"], string>> = {
  ecological_dilemma: "Hard choice", biosphere_milestone: "Life returns", chassis_loss: "Robot lost", conflict: "Conflict", world_event: "World",
  infrastructure: "Built", cooperation: "Together", defiance: "Refusal", betrayal: "Says and thinks",
};

function HighlightCard(props: { readonly item: HighlightItem; readonly opensRobot: boolean; readonly place: string; readonly onShow: () => void; readonly onShare: () => void }): ReactElement {
  const { item } = props;
  return (
    <article className="card">
      <div className="row-between"><span className="muted story-kind"><Icon name={highlightIcon(item.category)} size={12} />{CATEGORY[item.category]}</span><span className="muted">{item.epochLabel}</span></div>
      <div className="story-title">{humanizeAgentText(item.title)}</div>
      {props.place ? <p className="muted story-summary">{props.place}</p> : null}
      {item.summary ? <p className="muted story-summary">{humanizeAgentText(item.summary)}</p> : null}
      {item.radio ? <Speech text={item.radio} channel={item.radioChannel} /> : null}
      <Thought text={item.thought ?? ""} />
      <div className="chip-row">
        {item.lat !== undefined ? <button type="button" className="btn" onClick={props.onShow}>{props.opensRobot ? `Show ${item.callsign ?? "the robot"}` : "Show on the map"}</button> : null}
        {item.thought && item.radio ? <button type="button" className="btn" onClick={props.onShare}>Share</button> : null}
      </div>
    </article>
  );
}

function StoriesTab(props: ChroniclePanelProps): ReactElement {
  const { chronicle, recap, highlights, units } = props.world;
  return (
    <>
      {chronicle.headline ? <div className="card"><div className="story-title">{chronicle.headline}</div><p className="muted" style={{ margin: 0 }}>{chronicle.summaryParagraph}</p></div> : null}
      {highlights.length === 0 ? <p className="muted">Nothing notable has happened yet.</p> : null}
      {highlights.map((item) => <HighlightCard key={item.id} item={item} opensRobot={units.some((u) => u.unitId === item.unitId)} place={item.lat !== undefined && item.lon !== undefined ? props.describe({ lat: item.lat, lon: item.lon }) : ""} onShow={() => { props.onShowStory(item); }} onShare={() => { props.onShare(item); }} />)}
      {recap.buildsCompleted.length > 0 ? <div className="card"><h4>Finished building</h4>{recap.buildsCompleted.map((b) => <div key={b} className="muted">{humanizeAgentText(b)}</div>)}</div> : null}
    </>
  );
}

/** Who spoke, then the words: `CALLSIGN: message` on the wire. */
function RadioRow(props: { readonly item: TickerItem; readonly onShow: () => void }): ReactElement {
  const { item } = props;
  const split = item.text.indexOf(": ");
  return (
    <button type="button" className="list-row" onClick={props.onShow}>
      <span className="muted list-time">{clockOf(item.epochLabel)}</span>
      <span className={item.severity === "warn" ? "sev-warn" : ""}>{split > 0 ? <strong>{item.text.slice(0, split)} </strong> : null}{humanizeAgentText(split > 0 ? item.text.slice(split + 2) : item.text)}</span>
    </button>
  );
}

function RobotRow(props: { readonly unit: UnitView; readonly onShow: () => void }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  return (
    <button type="button" className="list-row" onClick={props.onShow}>
      <span className="robot-dot" style={{ background: unit.color }} />
      <span><strong>{unit.callsign}</strong> <span className={status.alert ? "sev-warn" : "muted"}>{status.alert ? status.label : jobText(unit)}</span><br /><span className="muted">{unit.transit ? "In flight" : unit.place}</span></span>
    </button>
  );
}

function RobotsTab(props: ChroniclePanelProps): ReactElement {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const found = props.world.units.filter((u) => wanted === "" || `${u.callsign} ${u.place} ${u.sponsorTag}`.toLowerCase().includes(wanted));
  return (
    <>
      <input className="input" type="search" placeholder="Callsign or place" aria-label="Find a robot" value={query} onChange={(e) => { setQuery(e.target.value); }} />
      {found.length === 0 ? <p className="muted">No robot matches.</p> : null}
      {found.slice(0, 80).map((u) => <RobotRow key={u.unitId} unit={u} onShow={() => { props.onShowUnit(u.unitId); }} />)}
    </>
  );
}

type ChronicleTab = "stories" | "radio" | "robots" | "charter";

const TABS: readonly TabOption<ChronicleTab>[] = [{ id: "stories", label: "Stories" }, { id: "radio", label: "Radio" }, { id: "robots", label: "Robots" }, { id: "charter", label: "Charter" }];

export function ChroniclePanel(props: ChroniclePanelProps): ReactElement {
  const [tab, setTab] = useState<ChronicleTab>("stories");
  const { ticker } = props.world;
  return (
    <aside className="side-panel" aria-label="Chronicle">
      <div className="panel-head">
        <div className="row-between"><strong className="panel-title">Chronicle</strong><CloseButton onClose={props.onClose} /></div>
        <Tabs label="Chronicle" options={TABS} value={tab} onChange={setTab} />
      </div>
      <div className="panel-body">
        {tab === "stories" ? <StoriesTab {...props} /> : null}
        {tab === "radio" ? (ticker.length === 0 ? <p className="muted">The radio is silent.</p> : ticker.map((item) => <RadioRow key={item.id} item={item} onShow={() => { props.onShowUnit(item.unitId); }} />)) : null}
        {tab === "robots" ? <RobotsTab {...props} /> : null}
        {tab === "charter" ? <CharterTab world={props.world} node={props.node} /> : null}
      </div>
    </aside>
  );
}
