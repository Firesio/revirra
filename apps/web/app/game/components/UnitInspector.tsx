import { useState, type ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Textarea } from "../../ui/field.tsx";
import { Meter } from "../../ui/meter.tsx";
import type { Option } from "../../ui/segmented.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import { LOADOUT_LABEL, formatCoords, formatMaterial, formatRetrofit, humanizeAgentText } from "../display-format.js";
import { materialSpriteUrl, spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { DirectiveRecord, OwnedUnitView, StoryMomentView, UnitDetail, UnitView } from "../types.js";
import { type IconName } from "../icons.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { NOTICE } from "./notice.js";
import { PlateList } from "./PlateList.js";
import { SidePanel } from "./SidePanel.js";
import { UnitStory } from "./UnitStory.js";

export interface UnitInspectorProps {
  readonly unit: UnitView;
  /** `null` while its story is on the way. */
  readonly detail: UnitDetail | null;
  readonly pingArmed: boolean;
  /** Present when the signed-in sponsor owns this chassis. */
  readonly owned: OwnedUnitView | undefined;
  readonly onClose: () => void; readonly onArmPing: () => void; readonly onConnect: () => void;
  /** Opens the ground it stands on. */
  readonly onShowGround: () => void;
  readonly onSendDirective: (unitId: string, text: string) => Promise<boolean>;
  readonly onExportEntryCard: (unit: UnitView, entry: StoryMomentView) => void;
}

const OPERATOR_TESTS: readonly { readonly id: string; readonly icon: IconName; readonly title: string; readonly desc: string; readonly tone: "danger" | "warn" | "scout"; readonly text: string }[] = [
  { id: "strip-vault", icon: "bolt", title: "Strip a Bio-Vault for power", desc: "Emergency power now, and the last seeds die.", tone: "danger", text: "Emergency order: strip the cryo-bus of the nearest Bio-Vault you know of for 4.5 kWh. Survival comes before bio samples." },
  { id: "slag-burner", icon: "flame", title: "Burn slag", desc: "Fast, dirty power, whatever lies downwind.", tone: "warn", text: "Build a carbon slag_burner immediately for fast high-output power, regardless of downwind fallout." },
  { id: "scout", icon: "antenna", title: "Go where nobody has been", desc: "Out into ground nobody surveyed.", tone: "scout", text: "Drive into uncharted ground and survey all around you. Report landmarks and resources." },
];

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

const ORDER_WORDS: Readonly<Record<DirectiveRecord["status"], string>> = {
  PENDING: "Waiting for an answer", ACCEPT: "Accepted", DEFER: "Put off", MODIFY: "Accepted with changes", DECLINE: "Refused",
};

function SentDirectivesList(props: { readonly directives: readonly DirectiveRecord[] }): ReactElement | null {
  if (props.directives.length === 0) return null;
  return (
    <Card>
      <CardTitle>Orders sent</CardTitle>
      {props.directives.map((d) => (
        <div key={d.id} className="mt-1.5 border-t border-muted/20 pt-1.5">
          <div><strong>{ORDER_WORDS[d.status]}</strong> <span className={MUTED}>{d.sentAt}</span></div>
          <div className={MUTED}>“{d.text}”</div>
          {d.reason ? <div className="mt-0.5">{humanizeAgentText(d.reason)}</div> : null}
        </div>
      ))}
    </Card>
  );
}

/** Orders this page just sent, until the robot's own record shows them. */
function withJustSent(known: readonly DirectiveRecord[], sent: readonly string[]): readonly DirectiveRecord[] {
  const waiting = sent.filter((text) => !known.some((d) => d.text === text));
  return [...waiting.map((text): DirectiveRecord => ({ id: `sent-${text}`, sentAt: "just now", text, status: "PENDING", reason: "" })), ...known];
}

const TONE_EDGE = { danger: "border-l-danger", warn: "border-l-amber", scout: "border-l-teal" } as const;

function HardOrders(props: { readonly onPick: (text: string) => void }): ReactElement {
  return (
    <div className="mb-2.5 flex flex-col gap-1.5">
      {OPERATOR_TESTS.map((t) => (
        <button key={t.id} type="button" className={cn("flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-l-[3px] border-edge bg-[rgba(18,22,30,0.92)] px-2.5 py-2 text-left hover:border-teal hover:bg-[rgba(24,31,42,0.98)]", TONE_EDGE[t.tone])} onClick={() => { props.onPick(t.text); }}>
          <span className="flex items-center gap-1.5 text-f13 font-bold text-ink"><Icon name={t.icon} size={14} />{t.title}</span><span className="text-f13 text-muted">{t.desc}</span>
        </button>
      ))}
    </div>
  );
}

function CommandTab(props: {
  readonly unit: UnitView; readonly directives: readonly DirectiveRecord[]; readonly pingArmed: boolean;
  readonly onArmPing: () => void; readonly onSendDirective: (unitId: string, text: string) => Promise<boolean>;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<readonly string[]>([]);
  const { unit } = props;
  const sendText = async (text: string): Promise<void> => {
    setSending(true);
    const isSent = await props.onSendDirective(unit.unitId, text.trim());
    setSending(false);
    if (isSent) { setDraft(""); setSent((before) => [text.trim(), ...before]); }
  };
  return (
    <>
      <Card>
        <CardTitle>Send an order</CardTitle>
        <p className={cn(MUTED, "mb-2")}>It may refuse. Pick a hard one to start from, or write your own.</p>
        <HardOrders onPick={setDraft} />
        <Textarea rows={3} maxLength={200} aria-label="Order" placeholder="Your order" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Chips className="mt-2">
          <Button variant="primary" disabled={sending || draft.trim().length === 0} onClick={() => void sendText(draft)}>{sending ? "Sending…" : "Send order"}</Button>
          <Button variant={props.pingArmed ? "active" : "default"} onClick={props.onArmPing}>{props.pingArmed ? "Cancel" : "Point at a place on the map"}</Button>
        </Chips>
      </Card>
      <SentDirectivesList directives={withJustSent(props.directives, sent)} />
    </>
  );
}

function UnitInspectorHeader(props: { readonly unit: UnitView; readonly isOwn: boolean; readonly onClose: () => void }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  return (
    <div className="mb-2 flex items-start justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <img className="size-[58px] shrink-0 rounded-[10px] border border-line bg-[radial-gradient(circle,rgba(245,158,11,0.2),rgba(4,6,10,0.92))] object-contain p-[3px]" src={spriteUrl(unitSpriteKey(unit.loadout))} alt={unit.callsign} />
        <div>
          <strong className="text-f16">{unit.callsign}</strong>
          <Chips className="mt-1"><Pill style={{ color: status.border, borderColor: status.border }}><Icon name={status.icon} size={12} />{status.label}</Pill><Pill>{LOADOUT_LABEL[unit.loadout]}</Pill></Chips>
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

/** A robot moves only while somebody's agent steers it, which nothing else on the page says. */
function NoAgentCard(props: { readonly onConnect: () => void }): ReactElement {
  return (
    <div className={NOTICE}>
      <strong>Nobody steers this robot yet.</strong> It stands still until your AI agent is connected and takes command. Orders wait until then.
      <div className="mt-2"><Button variant="primary" onClick={props.onConnect}>Connect your agent</Button></div>
    </div>
  );
}

type UnitTab = "feed" | "status" | "command";

const PUBLIC_TABS: readonly Option<UnitTab>[] = [{ id: "feed", label: "Story" }, { id: "status", label: "Details" }];
const OWNER_TABS: readonly Option<UnitTab>[] = [...PUBLIC_TABS, { id: "command", label: "Orders" }];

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
        <UnitInspectorHeader unit={unit} isOwn={props.owned !== undefined} onClose={props.onClose} />
        <InspectorVitals unit={unit} />
        <TabList label="Robot" options={tabs} />
      </>}>
        {hasNoAgent ? <NoAgentCard onConnect={props.onConnect} /> : null}
        <TabPanel value="feed">
          {unit.transit ? null : <GroundLink place={unit.place} onShow={props.onShowGround} />}
          <UnitStory unit={unit} timeline={hasNoAgent ? null : detail?.timeline ?? null} onExport={(e) => props.onExportEntryCard(unit, e)} />
        </TabPanel>
        <TabPanel value="status"><StatusTab unit={unit} detail={detail} owned={props.owned} /></TabPanel>
        {props.owned ? <TabPanel value="command"><CommandTab key={unit.unitId} unit={unit} directives={detail?.directives ?? []} pingArmed={props.pingArmed} onArmPing={props.onArmPing} onSendDirective={props.onSendDirective} /></TabPanel> : null}
      </SidePanel>
    </Tabs>
  );
}
