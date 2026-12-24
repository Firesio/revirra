/** The record of the world: its stories, and who gets on with whom. Everything that is a list or a number is under More. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CARD_BOX, CardTitle, Chips, LIST_ROW, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Input } from "../../ui/field.tsx";
import type { Option } from "../../ui/segmented.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import { highlightIcon } from "../director.js";
import { humanizeAgentText } from "../display-format.js";
import type { LatLon } from "../geo.js";
import type { HighlightItem, SponsorNodeView, UnitView, WorldView } from "../types.js";
import { jobText } from "../unit-status-badge.js";
import type { ChronicleTab } from "../url-state.js";
import { CharterTab } from "./CharterTab.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { SidePanel } from "./SidePanel.js";
import { TaleCards, type TaleCardsProps } from "./TaleCards.js";
import { Speech, Thought } from "./UnitStory.js";
import { WithWhomTab } from "./WithWhomTab.js";

export interface ChroniclePanelProps extends Omit<TaleCardsProps, "tales"> {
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
  infrastructure: "Built", cooperation: "Together", defiance: "Refusal", trade: "Trade", taken: "Taken", survival: "Power",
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

/** News that shows before somebody asks for the rest. */
const MAX_NEWS = 6;

function StoriesTab(props: ChroniclePanelProps): ReactElement {
  const { highlights, units, tales = [] } = props.world;
  const [all, setAll] = useState(false);
  return (
    <>
      <TaleCards tales={tales} seen={props.seen} onPlay={props.onPlay} onShareTale={props.onShareTale} />
      {highlights.length > 0 ? <h4 className="mt-3.5 mb-1.5 text-f13 font-bold text-muted">Also happened</h4> : null}
      {(all ? highlights : highlights.slice(0, MAX_NEWS)).map((item) => <HighlightCard key={item.id} item={item} opensRobot={units.some((u) => u.unitId === item.unitId)} place={item.lat !== undefined && item.lon !== undefined ? props.describe({ lat: item.lat, lon: item.lon }) : ""} onShow={() => { props.onShowStory(item); }} onShare={() => { props.onShare(item); }} />)}
      {!all && highlights.length > MAX_NEWS ? <Button onClick={() => { setAll(true); }}>Show older ones</Button> : null}
    </>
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

const FIRST_ROBOTS = 12;
const MAX_ROBOTS = 80;

function RobotList(props: ChroniclePanelProps): ReactElement {
  const { units } = props.world;
  const [query, setQuery] = useState(""); const [all, setAll] = useState(false);
  const wanted = query.trim().toLowerCase();
  const found = units.filter((u) => wanted === "" || `${u.callsign} ${u.place} ${u.sponsorTag}`.toLowerCase().includes(wanted));
  const shown = found.slice(0, all || wanted !== "" ? MAX_ROBOTS : FIRST_ROBOTS);
  return (
    <section aria-label="Everybody on the ground" className="mb-3.5">
      <h4 className="mb-1.5 text-f13 font-bold text-muted">Everybody on the ground</h4>
      <Input type="search" placeholder="Callsign or place" aria-label="Find a robot" value={query} onChange={(e) => { setQuery(e.target.value); }} />
      {found.length === 0 ? <p className={MUTED}>No robot matches.</p> : null}
      {shown.map((u) => <RobotRow key={u.unitId} unit={u} onShow={() => { props.onShowUnit(u.unitId); }} />)}
      {shown.length < Math.min(found.length, MAX_ROBOTS) ? <Button onClick={() => { setAll(true); }}>Show all</Button> : null}
    </section>
  );
}

/** For whoever wants to know exactly. Nothing here is needed to follow what goes on. */
function MoreTab(props: ChroniclePanelProps): ReactElement {
  const { chronicle, recap } = props.world;
  return (
    <>
      <RobotList {...props} />
      <h4 className="mb-1.5 text-f13 font-bold text-muted">How the land is doing</h4>
      {chronicle.headline ? <Card><div className={cn(STORY_TITLE, "mb-1")}>{chronicle.headline}</div><p className={MUTED}>{chronicle.summaryParagraph}</p></Card> : null}
      {recap.buildsCompleted.length > 0 ? <Card><CardTitle>Finished building</CardTitle>{recap.buildsCompleted.map((b) => <div key={b} className={MUTED}>{humanizeAgentText(b)}</div>)}</Card> : null}
      <CharterTab world={props.world} node={props.node} />
    </>
  );
}

const STORY_TITLE = "text-f15 font-bold leading-[1.35]";

type MainTab = "stories" | "radio" | "robots";

const TABS: readonly Option<MainTab>[] = [{ id: "stories", label: "Stories" }, { id: "radio", label: "Who with whom" }, { id: "robots", label: "More" }];
/** Links from before there were three still lead to the same things. */
const MAIN_TAB: Readonly<Record<ChronicleTab, MainTab>> = { stories: "stories", radio: "radio", trusts: "radio", robots: "robots", charter: "robots" };

export function ChroniclePanel(props: ChroniclePanelProps): ReactElement {
  return (
    <Tabs className="contents" options={TABS} value={MAIN_TAB[props.tab]} onChange={props.onTab}>
      <SidePanel label="Chronicle" head={<>
        <div className="flex items-center justify-between gap-2"><strong className="text-f16">Chronicle</strong><CloseButton onClose={props.onClose} /></div>
        <TabList label="Chronicle" options={TABS} />
      </>}>
        <TabPanel value="stories"><StoriesTab {...props} /></TabPanel>
        <TabPanel value="radio"><WithWhomTab world={props.world} onShowUnit={props.onShowUnit} /></TabPanel>
        <TabPanel value="robots"><MoreTab {...props} /></TabPanel>
      </SidePanel>
    </Tabs>
  );
}
