import { useState, type ReactElement } from "react";
import { formatNode, humanizeAgentText } from "../display-format.js";
import type { IconName } from "../icons.js";
import type { AwayRecapData, ChronicleSnapshot, CompactView, GlobalFeedItem, HighlightItem, HighlightsSnapshot, NodeMilestoneView, PlateTallyView, SectorBootstrap, SponsorNodeView, UnitView } from "../types.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { Tabs, type TabOption } from "./Tabs.js";
import { Speech, Thought } from "./UnitStory.js";

export interface HighlightsDrawerProps {
  readonly highlights: HighlightsSnapshot;
  readonly chronicle: ChronicleSnapshot;
  readonly sector: SectorBootstrap;
  readonly sponsorNode: SponsorNodeView | null;
  readonly onJumpToHex: (h3Index: string, unitId?: string) => void;
  readonly onExportCard: (item: HighlightItem) => void;
  readonly onClose: () => void;
}

const CATEGORY_LABEL: Readonly<Record<HighlightItem["category"], string>> = {
  ecological_dilemma: "Dilemma",
  biosphere_milestone: "Biosphere",
  chassis_loss: "Chassis Lost",
  conflict: "Conflict",
  world_event: "World Event",
  infrastructure: "Construction",
  cooperation: "Cooperation",
  defiance: "Refusal",
  betrayal: "Say vs Think",
};

const CATEGORY_ICON: Readonly<Record<HighlightItem["category"], IconName>> = {
  ecological_dilemma: "flask", biosphere_milestone: "leaf", chassis_loss: "close", conflict: "alert", world_event: "wind",
  infrastructure: "hammer", cooperation: "box", defiance: "question", betrayal: "thought",
};

function HighlightCard(props: { readonly item: HighlightItem; readonly onJump: () => void; readonly onExport: () => void }): ReactElement {
  const { item } = props;
  return (
    <article className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span className="pill"><Icon name={CATEGORY_ICON[item.category]} size={12} />{CATEGORY_LABEL[item.category]}</span>
        <span className="muted">{item.epochLabel}</span>
      </div>
      <div className="story-title">{humanizeAgentText(item.title)}</div>
      {item.summary ? <p className="muted story-summary">{humanizeAgentText(item.summary)}</p> : null}
      {item.radio ? <Speech text={item.radio} channel={item.radioChannel} /> : null}
      <Thought text={item.thought ?? ""} />
      <div className="chip-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={props.onJump}>View on Map</button>
        {item.thought !== undefined && item.radio !== undefined ? <button type="button" className="btn" onClick={props.onExport}>Share Card</button> : null}
      </div>
    </article>
  );
}

function ChronicleSummaryTab(props: { readonly chronicle: ChronicleSnapshot; readonly recap: AwayRecapData }): ReactElement {
  return (
    <>
      <div className="card">
        <div className="story-title">{props.chronicle.headline}</div>
        <p className="muted" style={{ margin: "4px 0 0" }}>{props.chronicle.summaryParagraph}</p>
      </div>
      {props.recap.buildsCompleted.length > 0 ? <div className="card"><h4>Completed Builds</h4>{props.recap.buildsCompleted.map((b) => <div key={b} className="muted"><Icon name="check" size={13} color="#4ade80" /> {humanizeAgentText(b)}</div>)}</div> : null}
      {props.recap.refusals.length > 0 ? (
        <div className="card">
          <h4>Directive Refusals</h4>
          {props.recap.refusals.map((r, i) => <div key={`${r.callsign}-${String(i)}`} style={{ marginBottom: 8 }}><div><strong>{r.callsign}</strong> · {r.status}</div><div className="muted">{r.reason}</div></div>)}
        </div>
      ) : null}
    </>
  );
}

function SponsorRewardsCard(props: { readonly node: SponsorNodeView }): ReactElement {
  const { node } = props;
  return (
    <div className="card">
      <h4>Your Node Rewards</h4>
      <div className="chip-row">
        <span className="pill">Foundry priority: +{node.foundryPriorityPct}%</span>
        <span className="pill mono">Chassis: {node.units.length}/{node.maxUnits}</span>
      </div>
    </div>
  );
}

/** Whether knowledge travels: copies, and copies somebody improved. */
function PlateTallyCard(props: { readonly tally: PlateTallyView | undefined }): ReactElement | null {
  const { tally } = props;
  if (!tally || tally.inscribed === 0) return null;
  return (
    <div className="card">
      <h4>Inscribed Plates</h4>
      <div className="chip-row">
        <span className="pill">Cut: {tally.inscribed}</span>
        <span className="pill">Copied: {tally.copies}</span>
        <span className="pill">Copied and amended: {tally.editedCopies}</span>
        <span className="pill pill-green">Between nodes: {tally.crossNodeCopies}</span>
      </div>
    </div>
  );
}

function CompactsCard(props: { readonly compacts: readonly CompactView[] }): ReactElement | null {
  if (props.compacts.length === 0) return null;
  return (
    <div className="card">
      <h4>Compacts</h4>
      {props.compacts.map((c) => (
        <div key={c.gridTag} className="row-between" style={{ marginTop: 5 }}>
          <span><strong style={{ color: "#22d3ee" }}>{c.gridTag}</strong> · {c.nodeIds.length} nodes</span>
          <span className="pill pill-green">{c.habitableKm2.toFixed(1)} km² · {c.greenHexes} living</span>
        </div>
      ))}
    </div>
  );
}

function MilestonesCard(props: { readonly milestones: readonly NodeMilestoneView[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.milestones.length === 0) return null;
  return (
    <div className="card">
      <h4>EQA Resupply Milestones</h4>
      {props.milestones.map((ms) => <div key={`${ms.nodeId}-${ms.id}`} style={{ marginTop: 5 }}><strong>{ms.label}</strong><div className="muted">{formatNode(ms.nodeId, props.units)}</div></div>)}
    </div>
  );
}

function BeaconCard(props: { readonly feed: readonly GlobalFeedItem[]; readonly units: readonly UnitView[] }): ReactElement | null {
  if (props.feed.length === 0) return null;
  return (
    <div className="card">
      <h4>CH-00 Global Beacon</h4>
      {props.feed.slice(0, 6).map((f) => (
        <div key={f.id} style={{ marginTop: 6, paddingLeft: 8, borderLeft: "2px solid #22d3ee" }}>
          <div className="muted">{f.epochLabel} · {f.callsign} · {formatNode(f.nodeId, props.units)}</div>
          <div>{f.message}</div>
        </div>
      ))}
    </div>
  );
}

function StandingsCard(props: { readonly standings: ChronicleSnapshot["nodeStandings"] }): ReactElement | null {
  if (props.standings.length === 0) return null;
  return (
    <div className="card">
      <h4>Node Standings</h4>
      {props.standings.map((m, i) => (
        <div key={`${String(i)}:${m.nodeLabel}`} style={{ marginTop: 7 }}>
          <div><strong>{m.nodeLabel}</strong></div>
          <div className="muted">
            {[m.title, m.habitableKm2 !== undefined ? `${m.habitableKm2.toFixed(1)} km² habitable` : `${String(m.greenHexes)} living cells`, m.cleanRun ? "no slag burned" : undefined, m.refusals > 0 ? `${String(m.refusals)} refusals` : undefined, m.beliefPct !== undefined ? `belief ${String(m.beliefPct)}%` : undefined].filter(Boolean).join(" · ")}
          </div>
        </div>
      ))}
    </div>
  );
}

function CharterTab(props: { readonly chronicle: ChronicleSnapshot; readonly sector: SectorBootstrap; readonly sponsorNode: SponsorNodeView | null }): ReactElement {
  const { sector } = props;
  return (
    <>
      <div className="card">
        <div className="row-between"><h4 style={{ margin: 0 }}>Habitable Territory</h4><strong style={{ color: "#2dd4bf" }}>{(sector.habitableKm2 ?? sector.revivedGreenHexes * 0.74).toFixed(1)} km²</strong></div>
        <div className="muted" style={{ marginTop: 3 }}>Land made liveable under the Earth Reclamation Charter 2427.</div>
      </div>
      {props.sponsorNode ? <SponsorRewardsCard node={props.sponsorNode} /> : null}
      <CompactsCard compacts={sector.compacts ?? []} />
      <MilestonesCard milestones={sector.nodeMilestones ?? []} units={sector.units} />
      <PlateTallyCard tally={sector.plateTally} />
      <BeaconCard feed={sector.globalFeed ?? []} units={sector.units} />
      <StandingsCard standings={props.chronicle.nodeStandings} />
    </>
  );
}

type ChronicleTab = "highlights" | "summary" | "charter";

const TABS: readonly TabOption<ChronicleTab>[] = [{ id: "highlights", label: "Highlights" }, { id: "summary", label: "Summary" }, { id: "charter", label: "Charter" }];

export function HighlightsDrawer(props: HighlightsDrawerProps): ReactElement {
  const [tab, setTab] = useState<ChronicleTab>("highlights");
  const items = props.highlights.items;
  return (
    <aside className="side-panel" aria-label="Chronicle">
      <div className="inspector-sticky">
        <div className="row-between" style={{ marginBottom: 8 }}><strong className="panel-title">World Chronicle</strong><CloseButton onClose={props.onClose} /></div>
        <Tabs label="Chronicle" options={TABS} value={tab} onChange={setTab} />
      </div>
      <div className="inspector-body">
        {tab === "highlights" && items.length === 0 ? <div className="card muted">Nothing notable has happened yet.</div> : null}
        {tab === "highlights" ? items.map((item) => <HighlightCard key={item.id} item={item} onJump={() => props.onJumpToHex(item.h3Index, item.unitId)} onExport={() => props.onExportCard(item)} />) : null}
        {tab === "summary" ? <ChronicleSummaryTab chronicle={props.chronicle} recap={props.sector.recap} /> : null}
        {tab === "charter" ? <CharterTab chronicle={props.chronicle} sector={props.sector} sponsorNode={props.sponsorNode} /> : null}
      </div>
    </aside>
  );
}
