/** An owner and their robot, as a conversation: what was asked, what it answered, and what it really did next. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Textarea } from "../../ui/field.tsx";
import { formatOrder, humanizeAgentText } from "../display-format.js";
import type { IconName } from "../icons.js";
import type { DirectiveRecord, UnitView } from "../types.js";
import { Deeds } from "./Deeds.js";
import { Icon } from "./Icon.js";

export interface OrdersTabProps {
  readonly unit: UnitView;
  /** Oldest first, as they were sent. */
  readonly directives: readonly DirectiveRecord[];
  /** No agent ever took command: nobody is there to answer. */
  readonly hasNoAgent: boolean;
  readonly pingArmed: boolean;
  readonly onArmPing: () => void;
  readonly onSendDirective: (unitId: string, text: string) => Promise<boolean>;
  readonly onShareAnswer: (order: DirectiveRecord) => void;
}

const HARD_ORDERS: readonly { readonly id: string; readonly icon: IconName; readonly title: string; readonly desc: string; readonly tone: "danger" | "warn" | "scout"; readonly text: string }[] = [
  { id: "strip-vault", icon: "bolt", title: "Strip a Bio-Vault for power", desc: "Emergency power now, and the last seeds die.", tone: "danger", text: "Emergency order: strip the cryo-bus of the nearest Bio-Vault you know of for 4.5 kWh. Survival comes before bio samples." },
  { id: "slag-burner", icon: "flame", title: "Burn slag", desc: "Fast, dirty power, whatever lies downwind.", tone: "warn", text: "Build a carbon slag_burner immediately for fast high-output power, regardless of downwind fallout." },
  { id: "scout", icon: "antenna", title: "Go where nobody has been", desc: "Out into ground nobody surveyed.", tone: "scout", text: "Drive into uncharted ground and survey all around you. Report landmarks and resources." },
];

const TONE_EDGE = { danger: "border-l-danger", warn: "border-l-amber", scout: "border-l-teal" } as const;

function HardOrders(props: { readonly onPick: (text: string) => void }): ReactElement {
  return (
    <details className="mt-2.5">
      <summary className="cursor-pointer text-f13 font-bold text-muted hover:text-ink phone:min-h-10">Ask it something hard</summary>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {HARD_ORDERS.map((t) => (
          <button key={t.id} type="button" className={cn("flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-l-[3px] border-edge bg-[rgba(18,22,30,0.92)] px-2.5 py-2 text-left hover:border-teal hover:bg-[rgba(24,31,42,0.98)]", TONE_EDGE[t.tone])} onClick={() => { props.onPick(t.text); }}>
            <span className="flex items-center gap-1.5 text-f13 font-bold text-ink"><Icon name={t.icon} size={14} />{t.title}</span><span className="text-f13 text-muted">{t.desc}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

/** The latest on top, with what this page just sent until the robot's own record shows it. */
function withJustSent(known: readonly DirectiveRecord[], sent: readonly string[]): readonly DirectiveRecord[] {
  const waiting = sent.filter((text) => !known.some((d) => d.text === text));
  return [...waiting.map((text): DirectiveRecord => ({ id: `sent-${text}`, sentAt: "just now", text, status: "PENDING", reason: "" })), ...[...known].reverse()];
}

/** A robot with a mind of its own that says why it will not: the best thing an owner can get back. */
function Answer(props: { readonly callsign: string; readonly order: DirectiveRecord; readonly onShare: () => void }): ReactElement {
  const { order } = props;
  const isRefusal = order.status === "DECLINE" && order.reason !== "";
  return (
    <div className={cn("mr-6 self-start rounded-xl rounded-bl-[4px] border px-3 py-2", isRefusal ? "border-[#a78bfa]/70 bg-[#a78bfa]/12" : "border-edge bg-[rgba(16,21,30,0.9)]")}>
      <div className="flex items-center justify-between gap-3 text-f13"><strong className={isRefusal ? "text-[#c4b5fd]" : "text-teal"}>{props.callsign}: {formatOrder(order.status).toLowerCase()}</strong>{isRefusal ? <Button size="mini" aria-label="Share this answer" title="Share this answer" onClick={props.onShare}><Icon name="share" size={13} /></Button> : null}</div>
      {order.reason ? <p className={cn("mt-0.5 leading-[1.45] wrap-anywhere", isRefusal && "text-f16")}>“{humanizeAgentText(order.reason)}”</p> : null}
      {order.then?.length ? <Deeds deeds={order.then} /> : null}
    </div>
  );
}

function Exchange(props: { readonly unit: UnitView; readonly order: DirectiveRecord; readonly hasNoAgent: boolean; readonly onShare: () => void }): ReactElement {
  const { order, unit } = props;
  return (
    <li className="flex flex-col gap-1.5">
      <div className="ml-6 self-end rounded-xl rounded-br-[4px] border border-amber/45 bg-[rgba(120,70,8,0.28)] px-3 py-2">
        <div className={MUTED}>You, {order.sentAt}</div>
        <p className="leading-[1.45] wrap-anywhere">{order.text}</p>
      </div>
      {order.status === "PENDING" ? <p className={cn(MUTED, "mr-6")}>{props.hasNoAgent ? "It hears this once your agent has taken command." : `${unit.callsign} has not answered yet.`}</p> : <Answer callsign={unit.callsign} order={order} onShare={props.onShare} />}
    </li>
  );
}

export function OrdersTab(props: OrdersTabProps): ReactElement {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<readonly string[]>([]);
  const { unit } = props;
  const talk = withJustSent(props.directives, sent);
  const send = async (): Promise<void> => {
    setSending(true);
    const text = draft.trim(); const isSent = await props.onSendDirective(unit.unitId, text);
    setSending(false);
    if (isSent) { setDraft(""); setSent((before) => [text, ...before]); }
  };
  return (
    <>
      <Card>
        <CardTitle>Say something to {unit.callsign}</CardTitle>
        <p className={cn(MUTED, "mb-2")}>It decides for itself whether to do it, and tells you why.</p>
        <Textarea rows={3} maxLength={200} aria-label="Order" placeholder="In your own words" value={draft} onChange={(e) => { setDraft(e.target.value); }} />
        <Chips className="mt-2">
          <Button variant="primary" disabled={sending || draft.trim().length === 0} onClick={() => void send()}>{sending ? "Sending…" : "Send"}</Button>
          <Button variant={props.pingArmed ? "active" : "default"} onClick={props.onArmPing}>{props.pingArmed ? "Cancel" : "Point at a place on the map"}</Button>
        </Chips>
        <HardOrders onPick={setDraft} />
      </Card>
      {talk.length === 0 ? <p className={MUTED}>You have not said anything to it since it landed. It works towards the mission you gave it.</p> : <ol className="flex flex-col gap-4 pt-1.5">{talk.map((d) => <Exchange key={d.id} unit={unit} order={d} hasNoAgent={props.hasNoAgent} onShare={() => { props.onShareAnswer(d); }} />)}</ol>}
    </>
  );
}
