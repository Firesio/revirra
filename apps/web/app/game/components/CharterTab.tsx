/** How the reclamation is going, for everybody and for each node. */

import type { ReactElement } from "react";
import { Card, CardTitle, MUTED, Pill } from "../../ui/card.tsx";
import { formatNode, humanizeAgentText } from "../display-format.js";
import type { ChronicleView, CompactView, GlobalFeedItem, NodeMilestoneView, PlateTallyView, SponsorNodeView, UnitView, WorldView } from "../types.js";

const ROW = "mt-[5px] flex items-center justify-between gap-2";

function CompactsCard(props: { readonly compacts: readonly CompactView[] }): ReactElement | null {
  if (props.compacts.length === 0) return null;
  return (
    <Card>
      <CardTitle>Shared grids</CardTitle>
      {props.compacts.map((c) => <div key={c.gridTag} className={ROW}><span><strong>{c.gridTag}</strong>, {c.nodeIds.length} nodes</span><Pill tone="green">{c.habitableKm2.toFixed(1)} km²</Pill></div>)}
    </Card>
  );
}

function MilestonesCard(props: { readonly milestones: readonly NodeMilestoneView[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.milestones.length === 0) return null;
  return <Card><CardTitle>Supply milestones</CardTitle>{props.milestones.map((m) => <div key={`${m.nodeId}-${m.id}`} className="mt-[5px]">{m.label}<div className={MUTED}>{formatNode(m.nodeId, props.units)}</div></div>)}</Card>;
}

/** Whether knowledge travels: copies, and copies somebody improved. */
function PlatesCard(props: { readonly tally: PlateTallyView }): ReactElement | null {
  const { inscribed, copies, editedCopies, crossNodeCopies } = props.tally;
  if (inscribed === 0) return null;
  return <Card><CardTitle>Inscribed plates</CardTitle><div className={MUTED}>{inscribed} cut, {copies} copied on, {editedCopies} of them amended, {crossNodeCopies} passed between nodes.</div></Card>;
}

function BeaconCard(props: { readonly feed: readonly GlobalFeedItem[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.feed.length === 0) return null;
  return <Card><CardTitle>Heard around the world</CardTitle>{props.feed.slice(0, 6).map((f) => <div key={f.id} className="mt-1.5">{humanizeAgentText(f.message)}<div className={MUTED}>{f.callsign}, {formatNode(f.nodeId, props.units)} · {f.epochLabel}</div></div>)}</Card>;
}

function standingLine(s: ChronicleView["nodeStandings"][number]): string {
  return [
    s.title, s.habitableKm2 !== undefined ? `${s.habitableKm2.toFixed(1)} km² habitable` : "", s.cleanRun ? "no slag burned" : "",
    s.refusals > 0 ? `${String(s.refusals)} orders refused` : "",
  ].filter(Boolean).join(", ");
}

export function CharterTab(props: { readonly world: WorldView; readonly node: SponsorNodeView | null }): ReactElement {
  const { world, node } = props;
  return (
    <>
      <Card><div className="flex items-center justify-between gap-2"><CardTitle className="">Habitable land</CardTitle><strong className="text-teal">{world.habitableKm2.toFixed(1)} km²</strong></div><div className={MUTED}>Made liveable again under the Earth Reclamation Charter 2427.</div></Card>
      {node ? <Card><CardTitle>Your node</CardTitle><div className={MUTED}>{node.units.length} of {node.maxUnits} robots sent.{node.foundryPriorityPct > 0 ? ` New ones are built ${String(node.foundryPriorityPct)}% faster.` : ""}</div></Card> : null}
      <CompactsCard compacts={world.compacts} />
      {world.chronicle.nodeStandings.length > 0 ? <Card><CardTitle>Nodes</CardTitle>{world.chronicle.nodeStandings.map((s, i) => <div key={`${String(i)}:${s.nodeLabel}`} className="mt-[7px]"><strong>{s.nodeLabel}</strong><div className={MUTED}>{standingLine(s)}</div></div>)}</Card> : null}
      <MilestonesCard milestones={world.nodeMilestones} units={world.units} />
      <BeaconCard feed={world.globalFeed} units={world.units} />
      <PlatesCard tally={world.plateTally} />
    </>
  );
}
