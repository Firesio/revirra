/** Everything around the map. Panels are loaded when first opened. */

import { lazy, Suspense, type ReactElement, type RefObject } from "react";
import { type Camera, GLOBE_DIST_KM, makeView } from "../camera.js";
import { highlightDistKm, type Story } from "../director.js";
import { weatherOver } from "../fronts.js";
import type { LatLon } from "../geo.js";
import { REGION_DIST_KM } from "../heading.js";
import type { SponsorSession } from "../sponsor-client.js";
import type { SponsorNodeView } from "../types.js";
import { groundAt } from "../world-state.js";
import { CameraControls } from "./CameraControls.js";
import { FleetBar } from "./FleetBar.js";
import { showsMiniGlobe } from "./ground-painter.js";
import { IntroCard } from "./IntroCard.js";
import type { Landed } from "./DeployForm.js";
import type { MapEngine } from "./map-engine.js";
import { PickBar } from "./PickBar.js";
import { PlaceHeading } from "./PlaceHeading.js";
import { exportShareCardPng } from "./share-card-export.js";
import { StoryCard } from "./StoryCard.js";
import { TopActions } from "./TopActions.js";
import type { useSponsorActions } from "./use-sponsor-actions.js";
import type { Tour } from "./use-tour.js";
import type { JoinTab, Ui } from "./use-ui.js";
import { useUnitDetail, type useWorld } from "./use-world.js";

const ChroniclePanel = lazy(() => import("./ChroniclePanel.js").then((m) => ({ default: m.ChroniclePanel })));
const UnitInspector = lazy(() => import("./UnitInspector.js").then((m) => ({ default: m.UnitInspector })));
const SitePanel = lazy(() => import("./SitePanel.js").then((m) => ({ default: m.SitePanel })));
const DeployModal = lazy(() => import("./Modals.js").then((m) => ({ default: m.DeployModal })));
const SharePreviewModal = lazy(() => import("./Modals.js").then((m) => ({ default: m.SharePreviewModal })));

export interface Stage {
  readonly data: ReturnType<typeof useWorld>;
  readonly ui: Ui;
  readonly tour: Tour;
  readonly moves: { readonly showPoint: (at: LatLon, distKm?: number) => void; readonly showUnit: (unitId: string) => void; readonly zoomOut: (distKm: number) => void };
  readonly actions: ReturnType<typeof useSponsorActions>;
  readonly camera: Camera;
  readonly engine: RefObject<MapEngine | null>;
  readonly session: SponsorSession;
  readonly node: SponsorNodeView | null;
  readonly ownedIds: readonly string[];
  readonly describe: (at: LatLon) => string;
  readonly goHome: () => void;
  readonly onDeployed: (landed: Landed) => void;
  readonly onConnect: (tab?: JoinTab) => void;
  readonly pingFrom: (unitId: string, at: LatLon) => void;
}

interface Said {
  readonly callsign?: string | undefined;
  readonly place: string;
  readonly epochLabel?: string | undefined;
  readonly thought: string;
  readonly radio: string;
  readonly radioChannel?: string | undefined;
}

function share(ui: Ui, said: Said): void {
  const { callsign = "A robot", epochLabel = "", radioChannel, ...rest } = said;
  ui.setShareUrl(exportShareCardPng({ ...rest, callsign, epochLabel, isPrivate: radioChannel !== undefined && /private|node/i.test(radioChannel) }));
}

function UnitPanel(props: Stage & { readonly unitId: string }): ReactElement | null {
  const { data, ui, node } = props;
  const unit = data.live.world.units.find((u) => u.unitId === props.unitId);
  const detail = useUnitDetail(unit);
  if (!unit) return null;
  return (
    <UnitInspector
      unit={unit} detail={detail} owned={node?.units.find((u) => u.unitId === unit.unitId)} pingArmed={ui.picking === "ping"} onClose={ui.clearSelection}
      onConnect={() => { props.onConnect(); }} onShowGround={() => { props.moves.showPoint({ lat: unit.lat, lon: unit.lon }); }}
      onArmPing={() => { if (ui.picking === "ping") ui.stopPicking(); else ui.setPicking("ping"); }} onSendDirective={props.actions.sendDirective}
      onExportEntryCard={(u, e) => { share(ui, { callsign: u.callsign, place: u.place, epochLabel: e.epochLabel, thought: e.thought, radio: e.radio ?? "", radioChannel: e.radioChannel }); }}
    />
  );
}

function OpenPanel(props: Stage): ReactElement | null {
  const { data, ui, moves, node, ownedIds } = props;
  const { selection } = ui;
  const { units, epochMin } = data.live.world;
  if (selection.kind === "unit") return <UnitPanel key={selection.unitId} {...props} unitId={selection.unitId} />;
  if (selection.kind === "ground") {
    const place = props.describe(selection.at);
    return (
      <SitePanel
        at={selection.at} place={place} cell={groundAt(data.ground, selection.at)} terrain={props.engine.current?.terrainAt(selection.at)} units={units} epochMin={epochMin}
        own={units.filter((u) => ownedIds.includes(u.unitId))} onPing={(unitId) => { props.pingFrom(unitId, selection.at); }} onShowUnit={moves.showUnit} onClose={ui.clearSelection}
      />
    );
  }
  if (!ui.showChronicle) return null;
  return (
    <ChroniclePanel
      world={data.live.world} node={node} describe={props.describe} onShowUnit={moves.showUnit} onClose={() => { ui.setShowChronicle(false); }}
      onShowStory={(item) => { if (units.some((u) => u.unitId === item.unitId)) moves.showUnit(item.unitId ?? ""); else if (item.lat !== undefined && item.lon !== undefined) moves.showPoint({ lat: item.lat, lon: item.lon }, highlightDistKm(item)); }}
      onShare={(item) => { share(ui, { callsign: item.callsign, place: "", epochLabel: item.epochLabel, thought: item.thought ?? "", radio: item.radio ?? "", radioChannel: item.radioChannel }); }}
    />
  );
}

/** From here a whole region fits on the screen, so the viewer can find the land to pick. */
const WIDE_ENOUGH_KM = 5000;

function Dialogs(props: Stage): ReactElement {
  const { data, ui, camera, moves } = props;
  const pickOnGlobe = (): void => { ui.setPicking("landing"); if (camera.distKm < WIDE_ENOUGH_KM) moves.zoomOut(WIDE_ENOUGH_KM); };
  return (
    <>
      {ui.joinTab ? <DeployModal session={props.session} tab={ui.joinTab} onTab={ui.setJoinTab} names={data.names} landing={ui.landing} onLanding={ui.setLanding} isHidden={ui.picking === "landing"} onPickOnGlobe={pickOnGlobe} onDeployed={props.onDeployed} onClose={() => { ui.setJoinTab(null); }} /> : null}
      {ui.shareUrl ? <SharePreviewModal dataUrl={ui.shareUrl} onClose={() => { ui.setShareUrl(null); }} /> : null}
    </>
  );
}

function Picker(props: Stage): ReactElement | null {
  const { ui, engine } = props;
  if (ui.picking === "none") return null;
  const { marker, picking } = ui;
  const confirm = (): void => {
    if (!marker) return;
    if (picking === "landing") ui.setLanding({ at: marker, label: props.describe(marker) });
    else if (ui.selection.kind === "unit") props.pingFrom(ui.selection.unitId, marker);
    ui.setPicking("none");
    if (picking === "landing") ui.setMarker(null);
  };
  return <PickBar purpose={picking} spot={marker ? props.describe(marker) : null} isSea={marker !== null && engine.current?.terrainAt(marker)?.isLand === false} onConfirm={confirm} onCancel={ui.stopPicking} />;
}

function BottomBar(props: Stage): ReactElement | null {
  const { data, ui, tour, moves } = props;
  const { units } = data.live.world;
  if (data.phase !== "ready" || ui.picking !== "none") return null;
  const follow = (story: Story): void => { if (story.unitId && units.some((u) => u.unitId === story.unitId)) moves.showUnit(story.unitId); else moves.showPoint(story, story.distKm); };
  const { story } = tour;
  return (
    <div className="bottom-bar">
      {ui.hasPanel ? null : ui.showIntro ? <IntroCard isEmpty={units.length === 0} onWatch={ui.closeIntro} onJoin={() => { ui.closeIntro(); props.onConnect("deploy"); }} /> : story ? (
        <StoryCard story={story} onOpen={() => { follow(story); }} onNext={tour.next} onShare={() => { share(ui, { callsign: story.callsign, place: story.place, epochLabel: story.epochLabel, thought: story.thinks ?? "", radio: story.says ?? "", radioChannel: story.channel }); }} />
      ) : null}
      <FleetBar units={units} ownedIds={props.ownedIds} selectedId={ui.selection.kind === "unit" ? ui.selection.unitId : null} onSelect={(u) => { moves.showUnit(u.unitId); }} />
    </div>
  );
}

export function Hud(props: Stage): ReactElement {
  const { data, ui, tour, moves, camera, engine } = props;
  const { world } = data.live;
  const zoom = (ratio: number): void => { tour.stop(); engine.current?.zoomBy(ratio); };
  return (
    <>
      <PlaceHeading camera={camera} names={data.names} epochMin={world.epochMin} weather={weatherOver(world.fronts, camera)} streamStatus={data.streamStatus} isLand={engine.current?.terrainAt(camera)?.isLand} onAbout={() => { ui.closePanels(); ui.openIntro(); }} onEarth={() => { tour.stop(); moves.zoomOut(GLOBE_DIST_KM); }} onRegion={() => { tour.stop(); moves.zoomOut(REGION_DIST_KM); }} />
      <TopActions showChronicle={ui.showChronicle && ui.selection.kind === "none"} isLocal={window.location.hostname === "localhost"} onConnect={() => { props.onConnect(); }} onLocalAction={(a) => { void props.actions.runLocal(a, camera); }} onToggleChronicle={() => { data.refreshIfOld(); ui.toggleChronicle(); }} />
      <Suspense fallback={null}><OpenPanel {...props} /><Dialogs {...props} /></Suspense>
      <Picker {...props} />
      <BottomBar {...props} />
      <CameraControls
        touring={tour.touring} kmPerPx={makeView(camera, window.innerWidth, window.innerHeight).kmPerPx} hasMiniGlobe={showsMiniGlobe(camera.distKm, window.innerWidth)} settings={ui.settings} onChangeSettings={ui.changeSettings} isOpen={ui.showSettings} onOpen={ui.setShowSettings}
        onZoomIn={() => { zoom(1.9); }} onZoomOut={() => { zoom(1 / 1.9); }} onHome={() => { tour.stop(); props.goHome(); }} onEarth={() => { tour.stop(); moves.zoomOut(GLOBE_DIST_KM); }}
        onToggleTour={() => { if (tour.touring) tour.stop(); else { ui.closePanels(); tour.start(); } }}
      />
    </>
  );
}
