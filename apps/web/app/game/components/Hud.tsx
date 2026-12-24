/** Everything around the map. Panels are loaded when first opened. */

import { lazy, Suspense, type ReactElement, type RefObject } from "react";
import { type Camera, GLOBE_DIST_KM, makeView } from "../camera.js";
import { highlightSight, type Story } from "../director.js";
import { warningOver } from "../fronts.js";
import type { LatLon } from "../geo.js";
import { REGION_DIST_KM } from "../heading.js";
import type { SponsorSession } from "../sponsor-client.js";
import type { SponsorNodeView, StructureDetail } from "../types.js";
import { linkedRobot } from "../url-state.js";
import { groundAt, holdersOf } from "../world-state.js";
import { CameraControls } from "./CameraControls.js";
import { FleetBar } from "./FleetBar.js";
import { showsMiniGlobe } from "./ground-painter.js";
import { IntroCard } from "./IntroCard.js";
import type { Landed } from "./DeployForm.js";
import type { MapEngine } from "./map-engine.js";
import { PickBar } from "./PickBar.js";
import { PlaceHeading } from "./PlaceHeading.js";
import { type Said, shareAnswer, shareSaid, shareTale } from "./share.js";
import { StoryCard } from "./StoryCard.js";
import { StoryStage } from "./StoryStage.js";
import { TopActions } from "./TopActions.js";
import type { Moves } from "./use-moves.js";
import type { useSponsorActions } from "./use-sponsor-actions.js";
import type { Follows } from "./use-follows.js";
import type { Home } from "./use-home.js";
import type { StoryPlay } from "./use-story.js";
import type { Tour } from "./use-tour.js";
import type { Ui } from "./use-ui.js";
import type { JoinTab } from "../url-state.js";
import { useUnitDetail, type useWorld } from "./use-world.js";

const UnknownRobot = lazy(() => import("./UnknownRobot.js").then((m) => ({ default: m.UnknownRobot })));
const ChroniclePanel = lazy(() => import("./ChroniclePanel.js").then((m) => ({ default: m.ChroniclePanel })));
const UnitInspector = lazy(() => import("./UnitInspector.js").then((m) => ({ default: m.UnitInspector })));
const SitePanel = lazy(() => import("./SitePanel.js").then((m) => ({ default: m.SitePanel })));
const StructurePanel = lazy(() => import("./StructurePanel.js").then((m) => ({ default: m.StructurePanel })));
const HomeScreen = lazy(() => import("./HomeScreen.js").then((m) => ({ default: m.HomeScreen })));
const FollowScreen = lazy(() => import("./FollowScreen.js").then((m) => ({ default: m.FollowScreen })));
const DeployModal = lazy(() => import("./Modals.js").then((m) => ({ default: m.DeployModal })));
const SharePreviewModal = lazy(() => import("./Modals.js").then((m) => ({ default: m.SharePreviewModal })));

export interface Stage {
  readonly data: ReturnType<typeof useWorld>;
  /** The gauges of the opened building, once they are here. */
  readonly building: StructureDetail | null;
  readonly ui: Ui;
  readonly home: Home;
  readonly follows: Follows;
  readonly story: StoryPlay;
  readonly tour: Tour;
  readonly moves: Moves;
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

function share({ ui, data }: Stage, robot: string | undefined, said: Said): void {
  shareSaid(ui.setShareCard, data.live.world.units, robot, said);
}

function UnitPanel(props: Stage & { readonly unitId: string }): ReactElement | null {
  const { data, ui, node } = props;
  const linked = linkedRobot(data.live.world.units, props.unitId, data.phase === "ready");
  const unit = linked.kind === "found" ? linked.unit : undefined;
  const detail = useUnitDetail(unit);
  if (!unit) return linked.kind === "gone" ? <UnknownRobot onClose={ui.clearSelection} /> : null;
  return (
    <UnitInspector
      unit={unit} detail={detail} epochMin={data.live.world.epochMin} follows={props.follows} owned={node?.units.find((u) => u.unitId === unit.unitId)} pingArmed={ui.picking === "ping"} onClose={ui.clearSelection}
      onConnect={() => { props.onConnect(); }} onShowGround={() => { props.moves.showPoint({ lat: unit.lat, lon: unit.lon }); }}
      onArmPing={() => { if (ui.picking === "ping") ui.stopPicking(); else ui.setPicking("ping"); }} onSendDirective={props.actions.sendDirective}
      onShareAnswer={(u, order) => { shareAnswer(ui.setShareCard, u, order); }}
      onExportEntryCard={(u, e) => { share(props, u.unitId, { callsign: u.callsign, place: u.place, epochLabel: e.epochLabel, thought: e.thought, radio: e.radio ?? "", radioChannel: e.radioChannel }); }}
    />
  );
}

/** From this many radii away the whole circle is on the screen, beside the panel. */
const CIRCLE_FITS = 3.4;

/** Nothing until the ground is here: only then is it known whether the building still stands. */
function BuildingPanel(props: Stage & { readonly structureId: string; readonly at: LatLon }): ReactElement | null {
  const { data, ui, moves, at } = props;
  const cell = groundAt(data.ground, at);
  if (!cell) return null;
  return (
    <StructurePanel
      structureId={props.structureId} cell={cell} place={props.describe(at)} detail={props.building} world={data.live.world} ground={data.ground} isStill={ui.settings.reducedMotion}
      onShowReach={(radiusKm) => { moves.approach(at, radiusKm * CIRCLE_FITS); }}
      onShowUnit={moves.showUnit} onShowGround={() => { moves.openGround(at); }} onShowStructure={(id, there) => { moves.showStructure(id, { lat: there.lat, lon: there.lon }); }} onClose={ui.clearSelection}
    />
  );
}

function OpenPanel(props: Stage): ReactElement | null {
  const { data, ui, moves, node, ownedIds } = props;
  const { selection } = ui;
  const { units, epochMin, territories } = data.live.world;
  if (selection.kind === "unit") return <UnitPanel key={selection.unitId} {...props} unitId={selection.unitId} />;
  if (selection.kind === "structure") return <BuildingPanel {...props} structureId={selection.structureId} at={selection.at} />;
  if (selection.kind === "ground") {
    const place = props.describe(selection.at);
    const cell = groundAt(data.ground, selection.at);
    return (
      <SitePanel
        at={selection.at} place={place} cell={cell} holder={cell && holdersOf(territories).get(cell.h3Index)}
        terrain={props.engine.current?.terrainAt(selection.at)} reliefM={props.engine.current?.reliefAt(selection.at)} units={units} epochMin={epochMin}
        own={units.filter((u) => ownedIds.includes(u.unitId))} onPing={(unitId) => { props.pingFrom(unitId, selection.at); }} onShowUnit={moves.showUnit} onShowStructure={(id) => { moves.openStructure(id, selection.at); }} onClose={ui.clearSelection}
      />
    );
  }
  if (!ui.chronicleTab) return null;
  return (
    <ChroniclePanel
      world={data.live.world} node={node} tab={ui.chronicleTab} onTab={ui.setChronicleTab} describe={props.describe} onShowUnit={moves.showUnit} onClose={() => { ui.setChronicleTab(null); }}
      seen={props.story.seen} onPlay={ui.openStory} onShareTale={(tale) => { shareTale(ui.setShareCard, tale); }}
      onShowStory={(item) => { if (units.some((u) => u.unitId === item.unitId)) moves.showUnit(item.unitId ?? ""); else if (item.lat !== undefined && item.lon !== undefined) moves.showPoint(highlightSight({ ...item, lat: item.lat, lon: item.lon })); }}
      onShare={(item) => { share(props, item.unitId, { callsign: item.callsign, place: "", epochLabel: item.epochLabel, thought: item.thought ?? "", radio: item.radio ?? "", radioChannel: item.radioChannel }); }}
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
      {ui.isHomeOpen ? <HomeScreen session={props.session} home={props.home} units={data.live.world.units.filter((u) => props.ownedIds.includes(u.unitId))} everybody={data.live.world.units} moves={moves} onTell={props.actions.tellAll} onClose={ui.closeHome} /> : null}
      {ui.isFollowingOpen ? <FollowScreen follows={props.follows} hasOwn={props.ownedIds.length > 0} epochMin={data.live.world.epochMin} units={data.live.world.units} moves={moves} onJoin={() => { ui.closeFollowing(); props.onConnect("deploy"); }} onClose={ui.closeFollowing} /> : null}
      {ui.joinTab ? <DeployModal session={props.session} tab={ui.joinTab} onTab={ui.setJoinTab} names={data.names} landing={ui.landing} onLanding={ui.setLanding} isHidden={ui.picking === "landing"} onPickOnGlobe={pickOnGlobe} onDeployed={props.onDeployed} onClose={() => { ui.setJoinTab(null); }} /> : null}
      {ui.shareCard ? <SharePreviewModal card={ui.shareCard} onClose={() => { ui.setShareCard(null); }} /> : null}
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
  const follow = (story: Story): void => { if (story.unitId && units.some((u) => u.unitId === story.unitId)) moves.showUnit(story.unitId); else moves.showPoint(story); };
  const { story } = tour;
  return (
    <div className="pointer-events-none fixed right-[330px] bottom-3.5 left-3 z-20 flex items-end gap-2.5 *:pointer-events-auto in-data-panel:right-[640px] phone:right-2 phone:bottom-[calc(8px+env(safe-area-inset-bottom))] phone:left-2 phone:flex-col phone:items-stretch phone:gap-1.5 phone:in-data-panel:hidden short:right-16 short:flex-row short:items-end">
      {ui.hasPanel ? null : ui.showIntro ? <IntroCard isEmpty={units.length === 0} onWatch={ui.closeIntro} onJoin={() => { ui.closeIntro(); props.onConnect("deploy"); }} /> : story ? (
        <StoryCard story={story} unit={units.find((u) => u.unitId === story.unitId)} epochMin={data.live.world.epochMin} onOpen={() => { follow(story); }} onNext={tour.next} onShare={() => { share(props, story.unitId, { callsign: story.callsign, place: story.place, epochLabel: story.epochLabel, thought: story.thinks ?? "", radio: story.says ?? "", radioChannel: story.channel }); }} />
      ) : null}
      <FleetBar hasHome={props.home.hasNews} onHome={ui.openHome} followed={props.follows.list} onFollowing={ui.openFollowing} units={units} ownedIds={props.ownedIds} selectedId={ui.selection.kind === "unit" ? ui.selection.unitId : null} onSelect={(u) => { moves.showUnit(u.unitId); }} />
    </div>
  );
}

export function Hud(props: Stage): ReactElement {
  const { data, ui, tour, moves, camera, engine } = props;
  const { world } = data.live;
  if (ui.storyId !== null) return <><StoryStage {...props} /><Suspense fallback={null}><Dialogs {...props} /></Suspense></>;
  const zoom = (ratio: number): void => { tour.stop(); engine.current?.zoomBy(ratio); };
  return (
    <>
      <PlaceHeading camera={camera} names={data.names} epochMin={world.epochMin} weather={warningOver(world.fronts, camera)} streamStatus={data.streamStatus} isLand={engine.current?.terrainAt(camera)?.isLand} onAbout={() => { ui.closePanels(); ui.openIntro(); }} onEarth={() => { tour.stop(); moves.zoomOut(GLOBE_DIST_KM); }} onRegion={() => { tour.stop(); moves.zoomOut(REGION_DIST_KM); }} />
      <TopActions showChronicle={ui.chronicleTab !== null && ui.selection.kind === "none"} isLocal={window.location.hostname === "localhost"} onConnect={() => { props.onConnect(props.ownedIds.length > 0 ? "agent" : "deploy"); }} onLocalAction={(a) => { void props.actions.runLocal(a, camera); }} onToggleChronicle={() => { data.refreshIfOld(); ui.toggleChronicle(); }} />
      {/* Apart, so that loading a dialog never takes the open panel away. */}
      <Suspense fallback={null}><OpenPanel {...props} /></Suspense>
      <Suspense fallback={null}><Dialogs {...props} /></Suspense>
      <Picker {...props} />
      <BottomBar {...props} />
      <CameraControls
        touring={tour.touring} kmPerPx={makeView(camera, window.innerWidth, window.innerHeight).kmPerPx} hasMiniGlobe={showsMiniGlobe(camera.distKm, window.innerWidth)} settings={ui.settings} onChangeSettings={ui.changeSettings}
        onZoomIn={() => { zoom(1.9); }} onZoomOut={() => { zoom(1 / 1.9); }} onHome={() => { tour.stop(); props.goHome(); }} onEarth={() => { tour.stop(); moves.zoomOut(GLOBE_DIST_KM); }}
        onToggleTour={() => { if (tour.touring) tour.stop(); else { ui.closePanels(); tour.start(); } }}
      />
    </>
  );
}
