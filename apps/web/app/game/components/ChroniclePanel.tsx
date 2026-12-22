/** The record of the world: its stories, its radio, everybody in it, and how the charter is going. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CARD_BOX, CardTitle, Chips, LIST_ROW, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Input } from "../../ui/field.tsx";
import type { Option } from "../../ui/segmented.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import { highlightIcon } from "../director.js";
import { clockOf, humanizeAgentText } from "../display-format.js";
import type { LatLon } from "../geo.js";
import type { HighlightItem, SponsorNodeView, TickerItem, UnitView, WorldView } from "../types.js";
import { jobText } from "../unit-status-badge.js";
import type { ChronicleTab } from "../url-state.js";
import { CharterTab } from "./CharterTab.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { SidePanel } from "./SidePanel.js";
import { Speech, Thought } from "./UnitStory.js";

export interface ChroniclePanelProps {
  readonly world: WorldView;
  readonly node: SponsorNodeView | null;
  readonly tab: ChronicleTab;
  readonly onTab: (tab: ChronicleTab) => void;
  readonly onShowStory: (item: HighlightItem) => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onShare: (item: HighlightItem) => void;
  readonly describe: (at: LatLon) => string;
  readonly onClose: () => void;
}

const CATEGORY: Readonly<Record<HighlightItem["category"], string>> = {
  ecological_dilemma: "Hard choice", biosphere_milestone: "Life returns", chassis_loss: "Robot lost", conflict: "Conflict", world_event: "World",
  infrastructure: "Built", cooperation: "Together", defiance: "Refusal",
};

function HighlightCard(props: { readonly item: HighlightItem; readonly opensRobot: boolean; readonly place: string; readonly onShow: () => void; readonly onShare: () => void }): ReactElement {
  const { item } = props;
  return (
    <article className={CARD_BOX}>
      <div className="flex items-center justify-between gap-2"><span className={cn(MUTED, "inline-flex items-center gap-[5px]")}><Icon name={highlightIcon(item.category)} size={12} />{CATEGORY[item.category]}</span><span className={MUTED}>{item.epochLabel}</span></div>
      <div className={cn(STORY_TITLE, "mb-1")}>{humanizeAgentText(item.title)}</div>
      {props.place ? <p className={cn(MUTED, "line-clamp-2")}>{props.place}</p> : null}
      {item.summary ? <p className={cn(MUTED, "line-clamp-2")}>{humanizeAgentText(item.summary)}</p> : null}
      {item.radio ? <Speech text={item.radio} channel={item.radioChannel} /> : null}
      <Thought text={item.thought ?? ""} />
      <Chips>
        {item.lat !== undefined ? <Button onClick={props.onShow}>{props.opensRobot ? `Show ${item.callsign ?? "the robot"}` : "Show on the map"}</Button> : null}
        {item.thought && item.radio ? <Button onClick={props.onShare}>Share</Button> : null}
      </Chips>
    </article>
  );
}

function StoriesTab(props: ChroniclePanelProps): ReactElement {
  const { chronicle, recap, highlights, units } = props.world;
  return (
    <>
      {chronicle.headline ? <Card><div className={cn(STORY_TITLE, "mb-1")}>{chronicle.headline}</div><p className={MUTED}>{chronicle.summaryParagraph}</p></Card> : null}
      {highlights.length === 0 ? <p className={MUTED}>Nothing notable has happened yet.</p> : null}
      {highlights.map((item) => <HighlightCard key={item.id} item={item} opensRobot={units.some((u) => u.unitId === item.unitId)} place={item.lat !== undefined && item.lon !== undefined ? props.describe({ lat: item.lat, lon: item.lon }) : ""} onShow={() => { props.onShowStory(item); }} onShare={() => { props.onShare(item); }} />)}
      {recap.buildsCompleted.length > 0 ? <Card><CardTitle>Finished building</CardTitle>{recap.buildsCompleted.map((b) => <div key={b} className={MUTED}>{humanizeAgentText(b)}</div>)}</Card> : null}
    </>
  );
}

/** Who spoke, then the words: `CALLSIGN: message` on the wire. */
function RadioRow(props: { readonly item: TickerItem; readonly onShow: () => void }): ReactElement {
  const { item } = props;
  const split = item.text.indexOf(": ");
  return (
    <button type="button" className={LIST_ROW} onClick={props.onShow}>
      <span className={cn(MUTED, "shrink-0")}>{clockOf(item.epochLabel)}</span>
      <span className={item.severity === "warn" ? "text-warn" : ""}>{split > 0 ? <strong>{item.text.slice(0, split)} </strong> : null}{humanizeAgentText(split > 0 ? item.text.slice(split + 2) : item.text)}</span>
    </button>
  );
}

function RobotRow(props: { readonly unit: UnitView; readonly onShow: () => void }): ReactElement {
  const { unit } = props;
  return (
    <button type="button" className={LIST_ROW} onClick={props.onShow}>
      <span className="mt-[5px] size-2.5 flex-none rounded-full" style={{ background: unit.color }} />
      <span><strong>{unit.callsign}</strong> <span className={MUTED}>{jobText(unit)}</span><br /><span className={MUTED}>{unit.transit ? "In flight" : unit.place}</span></span>
    </button>
  );
}

function RobotsTab(props: ChroniclePanelProps): ReactElement {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const found = props.world.units.filter((u) => wanted === "" || `${u.callsign} ${u.place} ${u.sponsorTag}`.toLowerCase().includes(wanted));
  return (
    <>
      <Input type="search" placeholder="Callsign or place" aria-label="Find a robot" value={query} onChange={(e) => { setQuery(e.target.value); }} />
      {found.length === 0 ? <p className={MUTED}>No robot matches.</p> : null}
      {found.slice(0, 80).map((u) => <RobotRow key={u.unitId} unit={u} onShow={() => { props.onShowUnit(u.unitId); }} />)}
    </>
  );
}

const STORY_TITLE = "text-f15 font-bold leading-[1.35]";

const TABS: readonly Option<ChronicleTab>[] = [{ id: "stories", label: "Stories" }, { id: "radio", label: "Radio" }, { id: "robots", label: "Robots" }, { id: "charter", label: "Charter" }];

function RadioTab(props: ChroniclePanelProps): ReactElement {
  const { ticker } = props.world;
  if (ticker.length === 0) return <p className={MUTED}>The radio is silent.</p>;
  return <>{ticker.map((item) => <RadioRow key={item.id} item={item} onShow={() => { props.onShowUnit(item.unitId); }} />)}</>;
}

export function ChroniclePanel(props: ChroniclePanelProps): ReactElement {
  return (
    <Tabs className="contents" options={TABS} value={props.tab} onChange={props.onTab}>
      <SidePanel label="Chronicle" head={<>
        <div className="flex items-center justify-between gap-2"><strong className="text-f16">Chronicle</strong><CloseButton onClose={props.onClose} /></div>
        <TabList label="Chronicle" options={TABS} />
      </>}>
        <TabPanel value="stories"><StoriesTab {...props} /></TabPanel>
        <TabPanel value="radio"><RadioTab {...props} /></TabPanel>
        <TabPanel value="robots"><RobotsTab {...props} /></TabPanel>
        <TabPanel value="charter"><CharterTab world={props.world} node={props.node} /></TabPanel>
      </SidePanel>
    </Tabs>
  );
}
