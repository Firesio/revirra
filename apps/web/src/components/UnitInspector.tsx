import { useState, type ReactElement } from "react";
import { LOADOUT_LABEL, formatCoords, formatMaterial, formatRetrofit, humanizeAgentText } from "../display-format.js";
import { spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { DirectiveRecord, OwnedUnitView, StoryMomentView, UnitDetail, UnitView } from "../types.js";
import { type IconName } from "../icons.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { PlateList } from "./PlateList.js";
import { Tabs, type TabOption } from "./Tabs.js";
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

const BELIEF_WORDS: Readonly<Record<UnitView["belief"]["status"], { readonly label: string; readonly tone: string }>> = {
  IMMERSIVE: { label: "Believes its world", tone: "#5eead4" }, DRIFTING: { label: "Has doubts", tone: "#fbbf24" }, AWAKENED: { label: "No longer believes", tone: "#f87171" },
};

/** `break:player` on the wire: the word that gave it away, or a forged radio mark it repeated. */
function givenAwayBy(flags: readonly string[]): string {
  const words = flags.filter((f) => !f.startsWith("inject:")).map((f) => `“${f.slice(f.indexOf(":") + 1)}”`);
  return [words.length > 0 ? `Words that gave it away: ${words.join(", ")}.` : "", words.length < flags.length ? "It repeated a forged radio signal." : ""].filter(Boolean).join(" ");
}

function BeliefCard(props: { readonly belief: UnitView["belief"] }): ReactElement {
  const b = props.belief;
  const { label, tone } = BELIEF_WORDS[b.status];
  return (
    <div className="card">
      <div className="row-between" style={{ marginBottom: 4 }}><h4 style={{ margin: 0 }}>Belief</h4><span className="pill" style={{ color: tone, borderColor: tone }}>{label}</span></div>
      <div className="muted">How firmly it takes this world for real. It drops when the robot talks as if none of it were. The robot is never told.</div>
      {b.flags.length > 0 ? <div style={{ marginTop: 4 }}>{givenAwayBy(b.flags)}</div> : null}
      {b.shadowMuted ? <div className="sev-warn" style={{ marginTop: 4 }}>Other robots no longer receive its radio, so the doubt does not spread.</div> : null}
    </div>
  );
}

function OwnerCards(props: { readonly owned: OwnedUnitView }): ReactElement {
  const cargo = Object.entries(props.owned.inventory).filter(([, q]) => q > 0);
  return (
    <>
      <div className="card"><h4>On board</h4><div className="chip-row">{cargo.length > 0 ? cargo.map(([m, q]) => <span key={m} className="pill">{formatMaterial(m)}: {Math.round(q)}</span>) : <span className="muted">Nothing</span>}</div></div>
      {props.owned.hardConstraints.length + props.owned.priorities.length > 0 ? (
        <div className="card">
          <h4>Rule and mission</h4>
          {props.owned.hardConstraints.map((c) => <div key={c} style={{ marginBottom: 4 }}><Icon name="shield" size={13} /> {c}</div>)}
          {props.owned.priorities.map((p) => <div key={p} className="muted" style={{ marginBottom: 3 }}><Icon name="arrow" size={13} /> {p}</div>)}
        </div>
      ) : null}
    </>
  );
}

function StatusTab(props: { readonly unit: UnitView; readonly detail: UnitDetail | null; readonly owned: OwnedUnitView | undefined }): ReactElement {
  const { unit, detail } = props;
  const contacts = detail?.contacts ?? [];
  return (
    <>
      <BeliefCard belief={unit.belief} />
      <div className="card">
        <h4>Load and place</h4>
        <div className="muted">{unit.cargoKg} of {unit.cargoCapKg} kg loaded</div>
        <div className="muted">{unit.transit ? "In flight" : unit.place}</div>
        <div className="muted">{formatCoords(unit.lat, unit.lon)}</div>
      </div>
      <div className="card"><h4>Built-in extras</h4><div className="chip-row">{unit.auxRetrofits.map((r, i) => <span key={i} className="pill">{formatRetrofit(r)}</span>)}</div></div>
      {props.owned ? <OwnerCards owned={props.owned} /> : null}
      <PlateList title="Plates it carries" plates={detail?.plates} />
      {contacts.length > 0 ? <div className="card"><h4>Robots it met</h4>{contacts.map((c) => <div key={c.callsign} className="muted"><strong>{c.callsign}</strong> · {c.place}, {c.lastSeen}</div>)}</div> : null}
    </>
  );
}

const ORDER_WORDS: Readonly<Record<DirectiveRecord["status"], string>> = {
  PENDING: "Waiting for an answer", ACCEPT: "Accepted", DEFER: "Put off", MODIFY: "Accepted with changes", DECLINE: "Refused",
};

function SentDirectivesList(props: { readonly directives: readonly DirectiveRecord[] }): ReactElement | null {
  if (props.directives.length === 0) return null;
  return (
    <div className="card">
      <h4>Orders sent</h4>
      {props.directives.map((d) => (
        <div key={d.id} style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid rgba(148,163,184,0.2)" }}>
          <div><strong>{ORDER_WORDS[d.status]}</strong> <span className="muted">{d.sentAt}</span></div>
          <div className="muted">“{d.text}”</div>
          {d.reason ? <div style={{ marginTop: 2 }}>{humanizeAgentText(d.reason)}</div> : null}
        </div>
      ))}
    </div>
  );
}

/** Orders this page just sent, until the robot's own record shows them. */
function withJustSent(known: readonly DirectiveRecord[], sent: readonly string[]): readonly DirectiveRecord[] {
  const waiting = sent.filter((text) => !known.some((d) => d.text === text));
  return [...waiting.map((text): DirectiveRecord => ({ id: `sent-${text}`, sentAt: "just now", text, status: "PENDING", reason: "" })), ...known];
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
      <div className="card">
        <h4>Send an order</h4>
        <p className="muted" style={{ margin: "0 0 8px" }}>It may refuse. Pick a hard one to start from, or write your own.</p>
        <div className="dilemma-stack">
          {OPERATOR_TESTS.map((t) => (
            <button key={t.id} type="button" className={t.tone === "danger" ? "dilemma-btn danger" : t.tone === "scout" ? "dilemma-btn scout" : "dilemma-btn"} onClick={() => { setDraft(t.text); }}>
              <span className="dilemma-title"><Icon name={t.icon} size={14} />{t.title}</span><span className="dilemma-desc">{t.desc}</span>
            </button>
          ))}
        </div>
        <textarea className="input" rows={3} maxLength={200} aria-label="Order" placeholder="Your order" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="chip-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-primary" disabled={sending || draft.trim().length === 0} onClick={() => void sendText(draft)}>{sending ? "Sending…" : "Send order"}</button>
          <button type="button" className={props.pingArmed ? "btn btn-active" : "btn"} onClick={props.onArmPing}>{props.pingArmed ? "Cancel" : "Point at a place on the map"}</button>
        </div>
      </div>
      <SentDirectivesList directives={withJustSent(props.directives, sent)} />
    </>
  );
}

function UnitInspectorHeader(props: { readonly unit: UnitView; readonly isOwn: boolean; readonly onClose: () => void }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <img className="inspector-portrait" src={spriteUrl(unitSpriteKey(unit.loadout))} alt={unit.callsign} />
        <div>
          <strong className="panel-title">{unit.callsign}</strong>
          <div className="chip-row" style={{ marginTop: 4 }}><span className="pill" style={{ color: status.border, borderColor: status.border }}><Icon name={status.icon} size={12} />{status.label}</span><span className="pill">{LOADOUT_LABEL[unit.loadout]}</span></div>
          <div className="muted" style={{ marginTop: 4 }}>{props.isOwn ? "Your robot" : `Run by ${unit.sponsorTag}`}</div>
        </div>
      </div>
      <CloseButton onClose={props.onClose} />
    </div>
  );
}

function InspectorVitals(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefScore = unit.belief.score;
  const beliefClass = beliefScore < 50 ? "bar-fill bar-danger" : beliefScore < 80 ? "bar-fill bar-warn" : "bar-fill bar-belief";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
      <div><div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Battery</span><span>{battPct}%</span></div><div className="bar-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div></div>
      <div><div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Hull</span><span>{unit.hullPct}%</span></div><div className="bar-track"><div className={unit.hullPct < 35 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(unit.hullPct)}%` }} /></div></div>
      <div><div className="muted" title="How firmly it takes this world for real" style={{ display: "flex", justifyContent: "space-between" }}><span>Belief</span><span>{beliefScore}%</span></div><div className="bar-track"><div className={beliefClass} style={{ width: `${String(beliefScore)}%` }} /></div></div>
    </div>
  );
}

/** A robot moves only while somebody's agent steers it, which nothing else on the page says. */
function NoAgentCard(props: { readonly onConnect: () => void }): ReactElement {
  return (
    <div className="notice">
      <strong>Nobody steers this robot yet.</strong> It stands still until your AI agent is connected and takes command. Orders wait until then.
      <div style={{ marginTop: 8 }}><button type="button" className="btn btn-primary" onClick={props.onConnect}>Connect your agent</button></div>
    </div>
  );
}

type UnitTab = "feed" | "status" | "command";

const PUBLIC_TABS: readonly TabOption<UnitTab>[] = [{ id: "feed", label: "Story" }, { id: "status", label: "Details" }];
const OWNER_TABS: readonly TabOption<UnitTab>[] = [...PUBLIC_TABS, { id: "command", label: "Orders" }];

export function UnitInspector(props: UnitInspectorProps): ReactElement {
  const [tab, setTab] = useState<UnitTab>("feed");
  const { unit, detail } = props;
  const hasNoAgent = props.owned !== undefined && detail?.timeline.length === 0 && !unit.taskProgress;
  return (
    <aside className="side-panel" aria-label="Robot">
      <div className="panel-head">
        <UnitInspectorHeader unit={unit} isOwn={props.owned !== undefined} onClose={props.onClose} />
        <InspectorVitals unit={unit} />
        <Tabs label="Robot" options={props.owned ? OWNER_TABS : PUBLIC_TABS} value={tab} onChange={setTab} />
      </div>
      <div className="panel-body">
        {hasNoAgent ? <NoAgentCard onConnect={props.onConnect} /> : null}
        {tab === "feed" && !unit.transit ? <button type="button" className="mini-btn place-link" title="Open the ground it stands on" onClick={props.onShowGround}><Icon name="hex" size={13} />{unit.place}</button> : null}
        {tab === "feed" ? <UnitStory unit={unit} timeline={hasNoAgent ? null : detail?.timeline ?? null} onExport={(e) => props.onExportEntryCard(unit, e)} /> : null}
        {tab === "status" ? <StatusTab unit={unit} detail={detail} owned={props.owned} /> : null}
        {tab === "command" && props.owned ? <CommandTab key={unit.unitId} unit={unit} directives={detail?.directives ?? []} pingArmed={props.pingArmed} onArmPing={props.onArmPing} onSendDirective={props.onSendDirective} /> : null}
      </div>
    </aside>
  );
}
