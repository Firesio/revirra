/** How the reclamation is going, for everybody and for each node. */

import type { ReactElement } from "react";
import { formatNode, humanizeAgentText } from "../display-format.js";
import type { ChronicleView, CompactView, GlobalFeedItem, NodeMilestoneView, PlateTallyView, SponsorNodeView, UnitView, WorldView } from "../types.js";

function CompactsCard(props: { readonly compacts: readonly CompactView[] }): ReactElement | null {
  if (props.compacts.length === 0) return null;
  return (
    <div className="card">
      <h4>Shared grids</h4>
      {props.compacts.map((c) => <div key={c.gridTag} className="row-between" style={{ marginTop: 5 }}><span><strong>{c.gridTag}</strong>, {c.nodeIds.length} nodes</span><span className="pill pill-green">{c.habitableKm2.toFixed(1)} km²</span></div>)}
    </div>
  );
}

function MilestonesCard(props: { readonly milestones: readonly NodeMilestoneView[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.milestones.length === 0) return null;
  return <div className="card"><h4>Supply milestones</h4>{props.milestones.map((m) => <div key={`${m.nodeId}-${m.id}`} style={{ marginTop: 5 }}>{m.label}<div className="muted">{formatNode(m.nodeId, props.units)}</div></div>)}</div>;
}

/** Whether knowledge travels: copies, and copies somebody improved. */
function PlatesCard(props: { readonly tally: PlateTallyView }): ReactElement | null {
  const { inscribed, copies, editedCopies, crossNodeCopies } = props.tally;
  if (inscribed === 0) return null;
  return <div className="card"><h4>Inscribed plates</h4><div className="muted">{inscribed} cut, {copies} copied on, {editedCopies} of them amended, {crossNodeCopies} passed between nodes.</div></div>;
}

function BeaconCard(props: { readonly feed: readonly GlobalFeedItem[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.feed.length === 0) return null;
  return <div className="card"><h4>Heard around the world</h4>{props.feed.slice(0, 6).map((f) => <div key={f.id} style={{ marginTop: 6 }}>{humanizeAgentText(f.message)}<div className="muted">{f.callsign}, {formatNode(f.nodeId, props.units)} · {f.epochLabel}</div></div>)}</div>;
}

function standingLine(s: ChronicleView["nodeStandings"][number]): string {
  return [
    s.title, s.habitableKm2 !== undefined ? `${s.habitableKm2.toFixed(1)} km² habitable` : "", s.cleanRun ? "no slag burned" : "",
    s.refusals > 0 ? `${String(s.refusals)} orders refused` : "", s.beliefPct !== undefined ? `belief ${String(s.beliefPct)}%` : "",
  ].filter(Boolean).join(", ");
}

export function CharterTab(props: { readonly world: WorldView; readonly node: SponsorNodeView | null }): ReactElement {
  const { world, node } = props;
  return (
    <>
      <div className="card"><div className="row-between"><h4 style={{ margin: 0 }}>Habitable land</h4><strong className="figure">{world.habitableKm2.toFixed(1)} km²</strong></div><div className="muted">Made liveable again under the Earth Reclamation Charter 2427.</div></div>
      {node ? <div className="card"><h4>Your node</h4><div className="muted">{node.units.length} of {node.maxUnits} robots sent.{node.foundryPriorityPct > 0 ? ` New ones are built ${String(node.foundryPriorityPct)}% faster.` : ""}</div></div> : null}
      <CompactsCard compacts={world.compacts} />
      {world.chronicle.nodeStandings.length > 0 ? <div className="card"><h4>Nodes</h4>{world.chronicle.nodeStandings.map((s, i) => <div key={`${String(i)}:${s.nodeLabel}`} style={{ marginTop: 7 }}><strong>{s.nodeLabel}</strong><div className="muted">{standingLine(s)}</div></div>)}</div> : null}
      <MilestonesCard milestones={world.nodeMilestones} units={world.units} />
      <BeaconCard feed={world.globalFeed} units={world.units} />
      <PlatesCard tally={world.plateTally} />
    </>
  );
}
