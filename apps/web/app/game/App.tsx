import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { type Camera, GLOBE_DIST_KM } from "./camera.js";
import { BootOverlay } from "./components/BootOverlay.js";
import { EarthView } from "./components/EarthView.js";
import { Hud, type Stage } from "./components/Hud.js";
import type { Landed } from "./components/DeployForm.js";
import type { MapEngine } from "./components/map-engine.js";
import { useHome } from "./components/use-home.js";
import { useSponsorActions } from "./components/use-sponsor-actions.js";
import { useSponsorNode } from "./components/use-sponsor-node.js";
import { useTour } from "./components/use-tour.js";
import { type Moves, useMoves } from "./components/use-moves.js";
import { type Ui, useUi } from "./components/use-ui.js";
import { textScaleOf } from "./components/view-settings.js";
import { useStructureDetail, useWorld } from "./components/use-world.js";
import { LAND_NEAR_OTHERS } from "./components/landing.js";
import type { ReachView, StructureDetail, UnitView, WorldView } from "./types.js";
import { describePoint } from "./heading.js";
import type { LatLon } from "./geo.js";
import type { MapHit } from "./overlay/units.js";
import { dispatchKeyboardShortcut, type ShortcutHandlers } from "./shortcuts.js";
import type { MapScene } from "./scene.js";
import type { JoinTab } from "./url-state.js";
import { groundAt, type GroundMap } from "./world-state.js";
import { say, Toaster } from "../ui/toaster.tsx";

const NO_IDS: readonly string[] = [];
const NO_REACH: readonly ReachView[] = [];
/** Closer than this a tap on bare ground asks about that ground. */
const ASK_GROUND_KM = 2600;
/** How long a place that was pointed out stays marked. */
const MARK_MS = 20_000;

function useShortcuts(handlers: ShortcutHandlers): void {
  const latest = useRef(handlers); latest.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const onButton = e.key === " " && target?.tagName === "BUTTON";
      // A dialog, popover, tab row or switch that took the key has said so.
      if (onButton || e.defaultPrevented) return;
      const inDialog = document.querySelector('[role="dialog"]:not([popover]), :popover-open') !== null;
      const action = dispatchKeyboardShortcut({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, targetTagName: target?.tagName, isContentEditable: target?.isContentEditable, inDialog }, latest.current);
      if (action === "toggle_auto_director" || action?.startsWith("pan_")) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, []);
}

/** Fetches the ground around the camera, once per region. */
function useGroundInView({ lookAt, live }: ReturnType<typeof useWorld>, camera: Camera): void {
  const { regions } = live.world;
  useEffect(() => { lookAt(camera); }, [lookAt, camera, regions]);
}

function useScene(data: ReturnType<typeof useWorld>, ui: Ui, ownedIds: readonly string[], building: StructureDetail | null): MapScene {
  const { live, ground, names } = data;
  const { selection, marker, hasPanel } = ui;
  const { showBubbles, showTerritory, showDeposits, showFlags, showCells, reducedMotion, textSize } = ui.settings;
  const reaches = building?.reaches ?? NO_REACH;
  return useMemo(
    () => ({ ...live, ground, names, ownedIds, selection, reaches, marker, hasPanel, showBubbles, showTerritory, showDeposits, showFlags, showCells, reducedMotion, textScale: textScaleOf(textSize) }),
    [live, ground, names, ownedIds, selection, reaches, marker, hasPanel, showBubbles, showTerritory, showDeposits, showFlags, showCells, reducedMotion, textSize],
  );
}

type Actions = ReturnType<typeof useSponsorActions>;

interface Telling {
  readonly say: (text: string) => void;
  readonly describe: (at: LatLon) => string;
  readonly showUnit: (unitId: string) => void;
  readonly refreshSponsor: () => Promise<void>;
}

/** What follows a landing or an order to look somewhere. */
function useFollowUps(ui: Ui, actions: Actions, units: readonly UnitView[], tell: Telling) {
  const [awaited, setAwaited] = useState<string | null>(null);
  const hasArrived = awaited !== null && units.some((u) => u.unitId === awaited);
  // The new robot reaches the page with the next update of the world, a moment after the answer.
  useEffect(() => {
    if (!hasArrived || awaited === null) return;
    setAwaited(null); tell.showUnit(awaited);
  }, [hasArrived, awaited, tell]);
  const onDeployed = (landed: Landed): void => {
    ui.closeAll(); ui.closeIntro(); ui.setLanding(LAND_NEAR_OTHERS);
    tell.say(`${landed.callsign} is down: ${landed.place}`);
    setAwaited(landed.unitId);
    void tell.refreshSponsor();
  };
  const pingFrom = (unitId: string, at: LatLon): void => {
    const unit = units.find((u) => u.unitId === unitId);
    if (!unit) return;
    ui.setMarker(at);
    window.setTimeout(() => { ui.setMarker((now) => (now === at ? null : now)); }, MARK_MS);
    void actions.ping(at, unit, tell.describe(at));
  };
  return { onDeployed, pingFrom };
}

/** One's own robot, else anybody's, else the whole globe. */
function goToFirst(world: WorldView, ownedIds: readonly string[], moves: Moves): void {
  const first = world.units.find((u) => ownedIds.includes(u.unitId)) ?? world.units[0];
  if (first) moves.showUnit(first.unitId); else moves.zoomOut(GLOBE_DIST_KM);
}

interface PickedFrom {
  readonly ground: GroundMap;
  readonly camera: Camera;
  readonly moves: Moves;
}

/** What a press on the map opens; false where there is nothing to open. */
function openPicked(hit: MapHit | null, at: LatLon | null, { ground, camera, moves }: PickedFrom): boolean {
  if (hit?.kind === "unit") { moves.showUnit(hit.unitId); return true; }
  if (hit?.kind === "cluster") { if (at) moves.approach(at, camera.distKm / 4); return true; }
  if (!at || camera.distKm >= ASK_GROUND_KM) return false;
  const cell = hit ? ground.get(hit.h3Index) : groundAt(ground, at);
  if (hit?.kind === "structure" && cell) moves.openStructure(hit.structureId, { lat: cell.lat, lon: cell.lon });
  else moves.openGround(cell ?? at);
  return true;
}

export function App(): ReactElement {
  const engine = useRef<MapEngine | null>(null);
  const [camera, setCamera] = useState<Camera>({ lat: 18, lon: 20, distKm: GLOBE_DIST_KM });
  const data = useWorld(); const ui = useUi(); const sponsor = useSponsorNode(ui.joinTab !== null || ui.isHomeOpen);
  const { world } = data.live;
  const node = sponsor.session.status === "ready" ? sponsor.session.node : null;
  const ownedIds = useMemo(() => node?.units.map((u) => u.unitId) ?? NO_IDS, [node]);
  const home = useHome({ nodeId: node?.nodeId, isReady: data.phase === "ready", epochMin: world.epochMin, ui });
  const moves = useMoves(ui, data.live.world.units, engine);
  const tour = useTour(data.phase === "ready" && !ui.hasPanel && !ui.joinTab && !ui.isHomeOpen && !ui.showIntro, world, ownedIds, (story) => engine.current?.flyTo(story));
  const actions = useSponsorActions(ui.settings.sfxEnabled, say, data.reload);
  const building = useStructureDetail(ui.selection.kind === "structure" ? ui.selection.structureId : undefined, world.subtick);
  const scene = useScene(data, ui, ownedIds, building);
  useGroundInView(data, camera);
  const onPick = (hit: MapHit | null, at: LatLon | null): void => {
    if (ui.picking !== "none") { if (at) ui.setMarker(at); return; }
    if (!openPicked(hit, at, { ground: data.ground, camera, moves })) { tour.stop(); ui.clearSelection(); }
  };
  const goHome = (): void => { goToFirst(world, ownedIds, moves); };
  useShortcuts({
    onToggleAutoDirector: () => { if (tour.touring) tour.stop(); else { ui.closePanels(); tour.start(); } },
    onToggleHighlights: () => { data.refreshIfOld(); ui.toggleChronicle(); }, onEscapeDismiss: ui.dismiss, onResetCamera: goHome,
    onPan: (dx, dy) => { tour.stop(); engine.current?.pan(dx, dy); },
  });
  const describe = useCallback((at: LatLon) => describePoint(data.names, at), [data.names]);
  const { onDeployed, pingFrom } = useFollowUps(ui, actions, world.units, { say, describe, showUnit: moves.showUnit, refreshSponsor: sponsor.refresh });
  const onConnect = (tab: JoinTab = "agent"): void => { ui.setJoinTab(tab); };
  const stage: Stage = { data, building, ui, home, tour, moves, actions, camera, engine, session: sponsor.session, node, ownedIds, describe, goHome, onDeployed, onConnect, pingFrom };
  return (
    <div className="relative size-full overflow-hidden" data-panel={ui.hasPanel ? "" : undefined} data-picking={ui.picking === "none" ? undefined : ""}>
      <EarthView scene={scene} inputMode={ui.settings.inputMode} engineRef={engine} onPick={onPick} onCamera={setCamera} onTouched={tour.stop} />
      <BootOverlay phase={data.phase} onRetry={() => { void data.reload(); }} />
      <Hud {...stage} />
      <Toaster />
    </div>
  );
}
