import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { playSfx } from "./audio-fx.js";
import { type Camera, GLOBE_DIST_KM } from "./camera.js";
import { BootOverlay } from "./components/BootOverlay.js";
import { EarthView } from "./components/EarthView.js";
import { Hud, type Stage } from "./components/Hud.js";
import type { Landed } from "./components/DeployForm.js";
import type { MapEngine } from "./components/map-engine.js";
import { useSponsorActions } from "./components/use-sponsor-actions.js";
import { useSponsorNode } from "./components/use-sponsor-node.js";
import { useTour } from "./components/use-tour.js";
import { type JoinTab, type Ui, useToast, useUi } from "./components/use-ui.js";
import { textScaleOf } from "./components/view-settings.js";
import { useWorld } from "./components/use-world.js";
import { LAND_NEAR_OTHERS } from "./components/landing.js";
import { cameraFor } from "./director.js";
import type { UnitView, WorldView } from "./types.js";
import { describePoint } from "./heading.js";
import type { LatLon } from "./geo.js";
import type { MapHit } from "./overlay/units.js";
import { dispatchKeyboardShortcut, type ShortcutHandlers } from "./shortcuts.js";
import type { MapScene } from "./scene.js";
import { groundAt } from "./world-state.js";

const NO_IDS: readonly string[] = [];
const PLACE_KM = 32;
/** Closer than this a tap on bare ground asks about that ground. */
const ASK_GROUND_KM = 2600;
/** How long a place that was pointed out stays marked. */
const MARK_MS = 20_000;

/** Keeps the subject clear of the panel: left of it on a wide screen, above it on a phone. */
function parkFor(hasPanel: boolean): { readonly x: number; readonly y: number } {
  if (!hasPanel) return { x: 0, y: 0 };
  const isWide = window.innerWidth > 900 || window.innerHeight <= 500;
  return isWide ? { x: -190, y: 0 } : { x: 0, y: -window.innerHeight * 0.24 };
}

function useShortcuts(handlers: ShortcutHandlers): void {
  const latest = useRef(handlers); latest.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const onButton = e.key === " " && target?.tagName === "BUTTON";
      const action = onButton ? null : dispatchKeyboardShortcut({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, targetTagName: target?.tagName, isContentEditable: target?.isContentEditable }, latest.current);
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

function useScene(data: ReturnType<typeof useWorld>, ui: Ui, ownedIds: readonly string[]): MapScene {
  const { live, ground, names } = data;
  const { selection, marker, hasPanel } = ui;
  const { showBubbles, showTerritory, showCells, reducedMotion, textSize } = ui.settings;
  return useMemo(
    () => ({ ...live, ground, names, ownedIds, selection, marker, hasPanel, showBubbles, showTerritory, showCells, reducedMotion, textScale: textScaleOf(textSize) }),
    [live, ground, names, ownedIds, selection, marker, hasPanel, showBubbles, showTerritory, showCells, reducedMotion, textSize],
  );
}

/** Moves the camera to robots, places and back out. */
function useMoves(data: ReturnType<typeof useWorld>, ui: Ui, engine: React.RefObject<MapEngine | null>) {
  const { units } = data.live.world;
  const showPoint = (at: LatLon, distKm = PLACE_KM): void => { ui.setSelection({ kind: "ground", at }); engine.current?.flyTo({ ...at, distKm }, parkFor(true)); };
  const showUnit = (unitId: string): void => {
    const unit = units.find((u) => u.unitId === unitId);
    if (!unit) return;
    playSfx("select", ui.settings.sfxEnabled);
    ui.setSelection({ kind: "unit", unitId });
    engine.current?.flyTo(cameraFor(unit), parkFor(true));
  };
  const zoomOut = (distKm: number): void => { const now = engine.current?.rig.camera; if (now) engine.current?.flyTo({ ...now, distKm }); };
  return { showPoint, showUnit, zoomOut };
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
    ui.setJoinTab(null); ui.closePanels(); ui.closeIntro(); ui.setLanding(LAND_NEAR_OTHERS);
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
function goToFirst(world: WorldView, ownedIds: readonly string[], moves: ReturnType<typeof useMoves>): void {
  const first = world.units.find((u) => ownedIds.includes(u.unitId)) ?? world.units[0];
  if (first) moves.showUnit(first.unitId); else moves.zoomOut(GLOBE_DIST_KM);
}

export function App(): ReactElement {
  const engine = useRef<MapEngine | null>(null);
  const [camera, setCamera] = useState<Camera>({ lat: 18, lon: 20, distKm: GLOBE_DIST_KM });
  const data = useWorld(); const ui = useUi(); const [cameBack] = useState(ui.joinTab !== null); const sponsor = useSponsorNode(cameBack);
  const { toast, show: say } = useToast();
  const { world } = data.live;
  const node = sponsor.session.status === "ready" ? sponsor.session.node : null;
  const ownedIds = useMemo(() => node?.units.map((u) => u.unitId) ?? NO_IDS, [node]);
  const moves = useMoves(data, ui, engine);
  const tour = useTour(data.phase === "ready" && !ui.hasPanel && !ui.joinTab && !ui.showIntro, world, ownedIds, (story) => engine.current?.flyTo(story));
  const actions = useSponsorActions(ui.settings.sfxEnabled, say, data.reload);
  const scene = useScene(data, ui, ownedIds);
  useGroundInView(data, camera);
  const onPick = (hit: MapHit | null, at: LatLon | null): void => {
    if (ui.picking !== "none") { if (at) ui.setMarker(at); return; }
    if (hit?.kind === "unit") moves.showUnit(hit.unitId);
    else if (hit?.kind === "cluster") { if (at) engine.current?.flyTo({ ...at, distKm: camera.distKm / 4 }); }
    else if (at && camera.distKm < ASK_GROUND_KM) ui.setSelection({ kind: "ground", at: (hit ? data.ground.get(hit.h3Index) : groundAt(data.ground, at)) ?? at });
    else { tour.stop(); ui.clearSelection(); }
  };
  const goHome = (): void => { goToFirst(world, ownedIds, moves); };
  useShortcuts({
    onToggleAutoDirector: () => { if (tour.touring) tour.stop(); else { ui.closePanels(); tour.start(); } },
    onToggleHighlights: () => { data.refreshIfOld(); ui.toggleChronicle(); }, onEscapeDismiss: ui.dismiss, onResetCamera: goHome,
    onPan: (dx, dy) => { tour.stop(); engine.current?.pan(dx, dy); },
  });
  const describe = useCallback((at: LatLon) => describePoint(data.names, at), [data.names]);
  const { onDeployed, pingFrom } = useFollowUps(ui, actions, world.units, { say, describe, showUnit: moves.showUnit, refreshSponsor: sponsor.refresh });
  const onConnect = (tab: JoinTab = "agent"): void => { ui.setJoinTab(tab); void sponsor.refresh(); };
  const stage: Stage = { data, ui, tour, moves, actions, camera, engine, session: sponsor.session, node, ownedIds, describe, goHome, onDeployed, onConnect, pingFrom };
  return (
    <div className={`app-shell${ui.hasPanel ? " has-panel" : ""}${ui.picking === "none" ? "" : " is-picking"}`}>
      <EarthView scene={scene} inputMode={ui.settings.inputMode} engineRef={engine} onPick={onPick} onCamera={setCamera} onTouched={tour.stop} />
      <BootOverlay phase={data.phase} onRetry={() => { void data.reload(); }} />
      <Hud {...stage} />
      {toast ? <div className={toast.isError ? "toast err" : "toast"} role="status">{toast.text}</div> : null}
    </div>
  );
}
