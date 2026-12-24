/** What any two nodes have come to be to each other, from what they really did. */

import type { ReactElement } from "react";
import { Card, Chips, MUTED, Pill } from "../../ui/card.tsx";
import { nodeName } from "../display-format.js";
import type { RelationView, UnitView, WorldView } from "../types.js";

function NodeTag(props: { readonly nodeId: string; readonly units: readonly UnitView[] }): ReactElement {
  const color = props.units.find((u) => u.nodeId === props.nodeId)?.color ?? "#94a3b8";
  return <span className="inline-flex items-center gap-1.5"><span className="size-2.5 flex-none rounded-full" style={{ background: color }} /><strong>{nodeName(props.nodeId, props.units)}</strong></span>;
}

const times = (n: number, one: string, many = `${one}s`): string => `${String(n)} ${n === 1 ? one : many}`;

type Act = RelationView["acts"][number];

function actLine({ act, times: n }: Act, by: string, other: string): string {
  switch (act) {
    case "gift": return `${by} gave ${other} something ${times(n, "time")}`;
    case "taken": return `${by} took what ${other} had left or stored ${times(n, "time")}`;
    case "woken": return `${by} woke a robot of ${other} ${times(n, "time")}`;
    case "harm": return `${by} damaged what ${other} built ${times(n, "time")}`;
  }
}

function RelationCard(props: { readonly relation: RelationView; readonly units: readonly UnitView[] }): ReactElement | null {
  const { relation, units } = props;
  const [a, b] = relation.nodeIds;
  if (a === undefined || b === undefined) return null;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><NodeTag nodeId={a} units={units} /><span className={MUTED}>and</span><NodeTag nodeId={b} units={units} /></div>
      <Chips>
        {relation.trades > 0 ? <Pill tone="green">{times(relation.trades, "trade")}</Pill> : null}
        {relation.talks > 0 ? <Pill>{times(relation.talks, "message")}</Pill> : null}
      </Chips>
      {relation.acts.map((act) => <div key={`${act.byNodeId}:${act.act}`} className="mt-1.5 text-f14">{actLine(act, nodeName(act.byNodeId, units), nodeName(act.byNodeId === a ? b : a, units))}</div>)}
      <div className={`${MUTED} mt-1.5`}>Last dealt with each other {relation.lastAt}</div>
    </Card>
  );
}

export function TrustsTab(props: { readonly world: WorldView }): ReactElement {
  const { relations = [], units } = props.world;
  if (relations.length === 0) return <p className={MUTED}>No two nodes have dealt with each other yet.</p>;
  return <>{relations.map((r) => <RelationCard key={r.nodeIds.join()} relation={r} units={units} />)}</>;
}
