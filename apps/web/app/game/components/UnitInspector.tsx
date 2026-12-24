import { useState, type ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Meter } from "../../ui/meter.tsx";
import type { Option } from "../../ui/segmented.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import { LOADOUT_LABEL, formatCoords, formatMaterial, formatRetrofit } from "../display-format.js";
import { materialSpriteUrl, spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { DirectiveRecord, OwnedUnitView, StoryMomentView, UnitDetail, UnitView } from "../types.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { CloseButton } from "./CloseButton.js";
import { FollowButton } from "./FollowButton.js";
import { Icon } from "./Icon.js";
import { NOTICE } from "./notice.js";
import { OrdersTab } from "./OrdersTab.js";
import { PlateList } from "./PlateList.js";
import { Plight } from "./Plight.js";
import { SidePanel } from "./SidePanel.js";
import { UnitStory } from "./UnitStory.js";
import type { Follows } from "./use-follows.js";

export interface UnitInspectorProps {
  readonly unit: UnitView;
  /** `null` while its story is on the way. */
  readonly detail: UnitDetail | null;
  readonly epochMin: number;
  readonly follows: Pick<Follows, "has" | "toggle">;
  readonly pingArmed: boolean;
  /** Present when the signed-in sponsor owns this chassis. */
  readonly owned: OwnedUnitView | undefined;
  readonly onClose: () => void; readonly onArmPing: () => void; readonly onConnect: () => void;
  /** Opens the ground it stands on. */
  readonly onShowGround: () => void;
  readonly onSendDirective: (unitId: string, text: string) => Promise<boolean>;
  readonly onExportEntryCard: (unit: UnitView, entry: StoryMomentView) => void;
  readonly onShareAnswer: (unit: UnitView, order: DirectiveRecord) => void;
}

function OwnerCards(props: { readonly owned: OwnedUnitView }): ReactElement {
  const cargo = Object.entries(props.owned.inventory).filter(([, q]) => q > 0);
  return (
    <>
      <Card><CardTitle>On board</CardTitle><Chips>{cargo.length > 0 ? cargo.map(([m, q]) => <Pill key={m}><img src={materialSpriteUrl(m)} alt="" width={16} height={16} className="inline-block size-4 object-contain" />{formatMaterial(m)}: {Math.round(q)}</Pill>) : <span className={MUTED}>Nothing</span>}</Chips></Card>
      {props.owned.hardConstraints.length + props.owned.priorities.length > 0 ? (
        <Card>
          <CardTitle>Rule and mission</CardTitle>
          {props.owned.hardConstraints.map((c) => <div key={c} className="mb-1"><Icon name="shield" size={13} /> {c}</div>)}
          {props.owned.priorities.map((p) => <div key={p} className={cn(MUTED, "mb-[3px]")}><Icon name="arrow" size={13} /> {p}</div>)}
        </Card>
      ) : null}
    </>
  );
}

function StatusTab(props: { readonly unit: UnitView; readonly detail: UnitDetail | null; readonly owned: OwnedUnitView | undefined }): ReactElement {
  const { unit, detail } = props;
  const contacts = detail?.contacts ?? [];
  return (
    <>
      <Card>
        <CardTitle>Load and place</CardTitle>
        <div className={MUTED}>{unit.cargoKg} of {unit.cargoCapKg} kg loaded</div>
        <div className={MUTED}>{unit.transit ? "In flight" : unit.place}</div>
        <div className={MUTED}>{formatCoords(unit.lat, unit.lon)}</div>
      </Card>
      <Card><CardTitle>Built-in extras</CardTitle><Chips>{unit.auxRetrofits.map((r, i) => <Pill key={i}>{formatRetrofit(r)}</Pill>)}</Chips></Card>
      {props.owned ? <OwnerCards owned={props.owned} /> : null}
      <PlateList title="Plates it carries" plates={detail?.plates} />
      {contacts.length > 0 ? <Card><CardTitle>Robots it met</CardTitle>{contacts.map((c) => <div key={c.callsign} className={MUTED}><strong>{c.callsign}</strong> · {c.place}, {c.lastSeen}</div>)}</Card> : null}
    </>
  );
}

function UnitInspectorHeader(props: { readonly unit: UnitView; readonly isOwn: boolean; readonly follows: UnitInspectorProps["follows"]; readonly onClose: () => void }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  return (
    <div className="mb-2 flex items-start justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <img className="size-[58px] shrink-0 rounded-[10px] border border-line bg-[radial-gradient(circle,rgba(245,158,11,0.2),rgba(4,6,10,0.92))] object-contain p-[3px]" src={spriteUrl(unitSpriteKey(unit.loadout))} alt={unit.callsign} />
        <div>
          <strong className="text-f16">{unit.callsign}</strong>
          <Chips className="mt-1"><Pill style={{ color: status.border, borderColor: status.border }}><Icon name={status.icon} size={12} />{status.label}</Pill><Pill>{LOADOUT_LABEL[unit.loadout]}</Pill>{props.isOwn ? null : <FollowButton follows={props.follows} unit={unit} size="mini" />}</Chips>
          <div className={cn(MUTED, "mt-1")}>{props.isOwn ? "Your robot" : `Run by ${unit.sponsorTag}`}</div>
        </div>
      </div>
      <CloseButton onClose={props.onClose} />
    </div>
  );
}

function Vital(props: { readonly label: string; readonly pct: number; readonly warnBelow: number }): ReactElement {
  return <div><div className={cn(MUTED, "flex justify-between")}><span>{props.label}</span><span>{props.pct}%</span></div><Meter pct={props.pct} warn={props.pct < props.warnBelow} /></div>;
}

function InspectorVitals(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  return (
    <div className="mb-2 grid grid-cols-2 gap-2">
      <Vital label="Battery" pct={battPct} warnBelow={22} />
      <Vital label="Hull" pct={unit.hullPct} warnBelow={35} />
    </div>
  );
}

/** A robot moves only while somebody's agent steers it, which nothing else on the page says. Its owner has just seen it land. */
function NoAgentCard(props: { readonly unit: UnitView; readonly mission: string | undefined; readonly onConnect: () => void }): ReactElement {
  return (
    <div className={NOTICE}>
      <strong>{props.unit.callsign} is down, and nobody thinks for it yet.</strong>
      {props.mission ? <p className="mt-1.5">It carries your words: <em>“{props.mission}”</em></p> : null}
      <p className="mt-1.5">It stands still and cannot answer you until your own AI agent takes command. Then it reads this mission and makes up its mind.</p>
      <div className="mt-2"><Button variant="primary" onClick={props.onConnect}>Connect your agent</Button></div>
    </div>
  );
}

type UnitTab = "feed" | "status" | "command";

const PUBLIC_TABS: readonly Option<UnitTab>[] = [{ id: "feed", label: "Story" }, { id: "status", label: "Details" }];
const OWNER_TABS: readonly Option<UnitTab>[] = [...PUBLIC_TABS, { id: "command", label: "Talk to it" }];

function GroundLink(props: { readonly place: string; readonly onShow: () => void }): ReactElement {
  return (
    <button type="button" className={buttonClass("default", "mini", "mb-[9px] text-left text-muted")} title="Open the ground it stands on" onClick={props.onShow}><Icon name="hex" size={13} />{props.place}</button>
  );
}

export function UnitInspector(props: UnitInspectorProps): ReactElement {
  const [tab, setTab] = useState<UnitTab>("feed");
  const { unit, detail } = props;
  const hasNoAgent = props.owned !== undefined && detail?.timeline.length === 0 && !unit.taskProgress;
  const tabs = props.owned ? OWNER_TABS : PUBLIC_TABS;
  return (
    <Tabs className="contents" options={tabs} value={tab} onChange={setTab}>
      <SidePanel label="Robot" head={<>
        <UnitInspectorHeader unit={unit} isOwn={props.owned !== undefined} follows={props.follows} onClose={props.onClose} />
        <InspectorVitals unit={unit} />
        <TabList label="Robot" options={tabs} />
      </>}>
        <Plight unit={unit} epochMin={props.epochMin} className="mb-[9px]" />
        {hasNoAgent ? <NoAgentCard unit={unit} mission={props.owned?.priorities[0]} onConnect={props.onConnect} /> : null}
        <TabPanel value="feed">
          {unit.transit ? null : <GroundLink place={unit.place} onShow={props.onShowGround} />}
          <UnitStory unit={unit} timeline={hasNoAgent ? null : detail?.timeline ?? null} onExport={(e) => props.onExportEntryCard(unit, e)} />
        </TabPanel>
        <TabPanel value="status"><StatusTab unit={unit} detail={detail} owned={props.owned} /></TabPanel>
        {props.owned ? <TabPanel value="command"><OrdersTab key={unit.unitId} unit={unit} directives={detail?.directives ?? []} hasNoAgent={hasNoAgent} pingArmed={props.pingArmed} onArmPing={props.onArmPing} onSendDirective={props.onSendDirective} onShareAnswer={(order) => { props.onShareAnswer(unit, order); }} /></TabPanel> : null}
      </SidePanel>
    </Tabs>
  );
}
