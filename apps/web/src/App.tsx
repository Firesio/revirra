import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { playSfx } from "./audio-fx.js";
import { clampCameraToBounds, computeSectorBounds, createFlyToCamera, createFlyToTarget, cycleInputMode, panCameraByScreenDelta, pickAutoDirectorTarget, resolveViewTier, stepCameraFly, zoomCameraByWheel, type CameraFlyTarget, type InputMode } from "./camera.js";
import { BootOverlay } from "./components/BootOverlay.js";
import { CameraControls } from "./components/CameraControls.js";
import { DioramaCanvas } from "./components/DioramaCanvas.js";
import { HexInspector } from "./components/HexInspector.js";
import { HighlightsDrawer } from "./components/HighlightsDrawer.js";
import { LiveTicker } from "./components/LiveTicker.js";
import { DeployModal, SharePreviewModal } from "./components/Modals.js";
import { TopBar } from "./components/TopBar.js";
import { UnitInspector } from "./components/UnitInspector.js";
import { UnitRosterDock } from "./components/UnitRosterDock.js";
import { SpectatorDiffStream, applySubtickDiff, fetchPlanetOverview, fetchSectorSnapshots, postDevAdvance, postDevEvent } from "./data-client.js";
import { EMPTY_CHRONICLE, EMPTY_HIGHLIGHTS, EMPTY_SECTOR } from "./empty-sector.js";
import { formatLandmark } from "./display-format.js";
import { fallbackPlanetOverview } from "./planet-data.js";
import { axialToWorld, cameraForFleetOrCenter, type CameraState } from "./renderer-geometry.js";
import { exportShareCardPng } from "./share-card-export.js";
import { dispatchKeyboardShortcut } from "./shortcuts.js";
import { postSponsorDirective, postSponsorPing, type SponsorSession } from "./sponsor-client.js";
import { preloadAllSprites } from "./sprite-atlas.js";
import { useSponsorNode } from "./use-sponsor-node.js";
import type { ChronicleSnapshot, HighlightItem, HighlightsSnapshot, MapHexCell, PlanetOverview, SectorBootstrap, ThoughtRadioEntry, UnitView, ViewTier } from "./types.js";

function useSectorData() {
  const [phase, setPhase] = useState<"loading" | "ready" | "unreachable">("loading");
  const [sector, setSector] = useState<SectorBootstrap>(EMPTY_SECTOR);
  const [highlights, setHighlights] = useState<HighlightsSnapshot>(EMPTY_HIGHLIGHTS);
  const [chronicle, setChronicle] = useState<ChronicleSnapshot>(EMPTY_CHRONICLE);
  const [planet, setPlanet] = useState<PlanetOverview>(() => fallbackPlanetOverview());
  const [streamStatus, setStreamStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const reload = useCallback(async (): Promise<void> => {
    const snap = await fetchSectorSnapshots("/cdn", "s01-sf-bay");
    if (!snap) { setPhase((prev) => prev === "ready" ? prev : "unreachable"); return; }
    // The snapshot may be a little older than what the live stream already delivered.
    setSector((prev) => snap.bootstrap.subtick >= prev.subtick ? snap.bootstrap : prev);
    setHighlights(snap.highlights); setChronicle(snap.chronicle);
    setPhase("ready"); setPlanet(await fetchPlanetOverview(snap.bootstrap));
  }, []);
  useEffect(() => {
    let active = true; let stream: SpectatorDiffStream | null = null;
    const onVis = (): void => { if (document.visibilityState === "visible") void reload(); };
    void reload().then(() => {
      if (!active || typeof window === "undefined") return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      stream = new SpectatorDiffStream({ wsUrl: `${proto}//${window.location.host}/ws/spectator?sector=s01-sf-bay`, onDiff: (diff) => setSector((prev) => applySubtickDiff(prev, diff)), onStatus: setStreamStatus });
      stream.start();
    });
    document.addEventListener("visibilitychange", onVis);
    return () => { active = false; document.removeEventListener("visibilitychange", onVis); stream?.stop(); };
  }, [reload]);
  return { phase, sector, highlights, chronicle, planet, streamStatus, reload };
}

function useCameraController(sector: SectorBootstrap, reducedMotion: boolean) {
  const [camera, setCamera] = useState<CameraState>(() => ({ ...axialToWorld(4, 4), zoom: 0.44 }));
  const flyRef = useRef<CameraFlyTarget | null>(null);
  const rafRef = useRef<number>(0);
  const camRef = useRef<CameraState>(camera);
  camRef.current = camera;

  const stopFly = useCallback(() => {
    flyRef.current = null;
    if (rafRef.current) { window.cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
  }, []);

  const startFly = useCallback((nextFly: CameraFlyTarget | null, fallbackCam: CameraState) => {
    stopFly();
    if (!nextFly) { setCamera(fallbackCam); return; }
    flyRef.current = nextFly;
    const loop = (nowMs: number): void => {
      if (!flyRef.current) return;
      const stepped = stepCameraFly(flyRef.current, nowMs);
      setCamera(stepped.camera);
      if (stepped.done) stopFly();
      else rafRef.current = window.requestAnimationFrame(loop);
    };
    rafRef.current = window.requestAnimationFrame(loop);
  }, [stopFly]);

  const setCameraDirect = useCallback((next: CameraState) => { stopFly(); setCamera(next); }, [stopFly]);
  const flyToHex = useCallback((h3: string, minZoom = 1.05) => {
    const res = createFlyToTarget(camRef.current, sector, h3, performance.now(), reducedMotion, minZoom);
    startFly(res.fly, res.camera);
  }, [sector, reducedMotion, startFly]);
  const flyToCam = useCallback((target: CameraState) => {
    const res = createFlyToCamera(camRef.current, target, performance.now(), reducedMotion, 640);
    startFly(res.fly, res.camera);
  }, [reducedMotion, startFly]);

  useEffect(() => stopFly, [stopFly]);
  return { camera, camRef, setCameraDirect, flyToHex, flyToCam };
}

function useAutoDirector(enabled: boolean, items: readonly HighlightItem[], sector: SectorBootstrap, onFocus: (h3: string, uid?: string) => void): void {
  const visitedRef = useRef<string[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const step = (): void => {
      const target = pickAutoDirectorTarget(sector, items, visitedRef.current);
      if (!target) return;
      visitedRef.current = [...visitedRef.current.slice(-4), target.h3Index];
      onFocus(target.h3Index, target.unitId);
    };
    step();
    const id = window.setInterval(step, 5500);
    return () => window.clearInterval(id);
  }, [enabled, items, sector, onFocus]);
}

function useShortcuts(handlers: { onToggleAutoDirector: () => void; onToggleHighlights: () => void; onEscapeDismiss: () => void; onResetCamera: () => void; onPan: (dx: number, dy: number) => void }): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const action = dispatchKeyboardShortcut({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, targetTagName: target?.tagName, isContentEditable: target?.isContentEditable }, handlers);
      if (action === "toggle_auto_director" || action === "pan_up" || action === "pan_down" || action === "pan_left" || action === "pan_right") e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlers]);
}

function makeExportCard(sector: SectorBootstrap, unit: UnitView, entry: ThoughtRadioEntry): string | null {
  const cell = sector.cells.find((c) => c.h3Index === unit.h3Index);
  const hostLabel = typeof window !== "undefined" ? window.location.host : "revirra.org";
  return exportShareCardPng({ callsign: unit.callsign, modelShort: unit.modelShort, locationLabel: formatLandmark(cell), epochLabel: entry.epochLabel, thought: entry.thought, radio: entry.radio ?? "", radioChannel: entry.radioChannel, hostLabel });
}

function makeHighlightCard(sector: SectorBootstrap, item: HighlightItem): string | null {
  const cell = sector.cells.find((c) => c.h3Index === item.h3Index);
  const hostLabel = typeof window !== "undefined" ? window.location.host : "revirra.org";
  return exportShareCardPng({ callsign: item.callsign ?? "SECTOR-01", modelShort: item.modelShort ?? "MCP Agent", locationLabel: formatLandmark(cell), epochLabel: item.epochLabel, thought: item.thought ?? item.summary, radio: item.radio ?? item.title, radioChannel: item.radioChannel, hostLabel });
}

function useInitialCamera(loading: boolean, units: SectorBootstrap["units"], cells: SectorBootstrap["cells"], setCameraDirect: (c: CameraState) => void): void {
  const doneRef = useRef(false);
  useEffect(() => {
    if (!loading && !doneRef.current && cells.length > 0) {
      doneRef.current = true;
      const narrow = typeof window !== "undefined" && window.innerWidth < 700;
      const zoom = narrow ? 0.78 : 0.98;
      setCameraDirect(cameraForFleetOrCenter(units, cells, zoom, 0));
    }
  }, [loading, units, cells, setCameraDirect]);
}

function useToast(): { toast: { msg: string; err?: boolean } | null; showToast: (msg: string, err?: boolean) => void } {
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    window.setTimeout(() => setToast(null), 2800);
  }, []);
  return { toast, showToast };
}

function useViewTierSync(zoom: number): ViewTier {
  const [tier, setTier] = useState<ViewTier>(() => resolveViewTier(zoom));
  useEffect(() => { setTier((prev) => resolveViewTier(zoom, prev)); }, [zoom]);
  return tier;
}

function ownedUnitId(session: SponsorSession, unitId: string | null): string | undefined {
  return session.status === "ready" && unitId !== null && session.node.units.some((u) => u.unitId === unitId) ? unitId : undefined;
}

function useAppActions(data: ReturnType<typeof useSectorData>, cam: ReturnType<typeof useCameraController>, selectedUnitId: string | null, sponsor: SponsorSession, sfxEnabled: boolean, showToast: (m: string, e?: boolean) => void) {
  const selectTier = useCallback((t: ViewTier) => {
    playSfx("zoom", sfxEnabled);
    const narrow = typeof window !== "undefined" && window.innerWidth < 700;
    const zoom = t === "earth" ? 0.11 : t === "regional" ? (narrow ? 0.24 : 0.30) : narrow ? 0.82 : 1.02;
    const blend = t === "tactical" ? 0 : t === "regional" ? (narrow ? 0.2 : 0.35) : 0.5;
    cam.flyToCam(cameraForFleetOrCenter(data.sector.units, data.sector.cells, zoom, blend));
  }, [data.sector.units, data.sector.cells, cam, sfxEnabled]);
  const handleSendDirective = async (unitId: string, text: string): Promise<void> => {
    const res = await postSponsorDirective(unitId, text);
    if (res.ok) { playSfx("send", sfxEnabled); showToast("Directive transmitted over relay"); await data.reload(); }
    else showToast(res.status === 401 ? "Sign in required to send directives" : res.status === 403 ? "That chassis is not on your node" : "Directive failed", true);
  };
  const handlePingHex = async (cell: MapHexCell, setPingPreview: (v: { h3: string | null; label: string | null }) => void): Promise<void> => {
    const label = formatLandmark(cell);
    const res = await postSponsorPing(cell.h3Index, ownedUnitId(sponsor, selectedUnitId), `Survey ${label}`);
    if (res.ok) { playSfx("ping", sfxEnabled); setPingPreview({ h3: cell.h3Index, label }); showToast(`Orbital ping sent to ${label}`); await data.reload(); }
    else showToast(res.status === 401 ? "Sign in required to ping" : res.status === 404 ? "Deploy a chassis first" : "Ping failed", true);
  };
  const handleDirector = async (action: "advance_15m" | "advance_1h" | "acid_dust_front" | "acid_monsoon" | "orbital_debris_reentry"): Promise<void> => {
    const res = action === "advance_15m" ? await postDevAdvance(5) : action === "advance_1h" ? await postDevAdvance(20) : await postDevEvent({ kind: action, phase: "active", duration_min: action === "orbital_debris_reentry" ? 60 : 240 });
    if (res.ok) { showToast(`Director: ${action.replace(/_/g, " ")}`); await data.reload(); }
    else showToast("Director action failed", true);
  };
  return { selectTier, handleSendDirective, handlePingHex, handleDirector };
}

function useAppUiState() {
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedHexH3, setSelectedHexH3] = useState<string | null>(null);
  const [inspectFocus, setInspectFocus] = useState<{ kind: "hex" | "structure" | "poi"; structureId?: string }>({ kind: "hex" });
  const [showChronicle, setShowChronicle] = useState(false);
  const [autoDirector, setAutoDirector] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(false);
  const [showBubbles, setShowBubbles] = useState(true);
  const [showTerritory, setShowTerritory] = useState(true);
  const [inputMode, setInputMode] = useState<InputMode>("auto");
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [modal, setModal] = useState<"none" | "deploy">("none");
  const [orbitalPingArmed, setOrbitalPingArmed] = useState(false);
  const [pingPreview, setPingPreview] = useState<{ h3: string | null; label: string | null }>({ h3: null, label: null });
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  return { selectedUnitId, setSelectedUnitId, selectedHexH3, setSelectedHexH3, inspectFocus, setInspectFocus, showChronicle, setShowChronicle, autoDirector, setAutoDirector, sfxEnabled, setSfxEnabled, showBubbles, setShowBubbles, showTerritory, setShowTerritory, inputMode, setInputMode, reducedMotion, setReducedMotion, modal, setModal, orbitalPingArmed, setOrbitalPingArmed, pingPreview, setPingPreview, shareUrl, setShareUrl };
}

function computeMissionStats(sector: SectorBootstrap) {
  const powerOnlineCount = sector.cells.flatMap((c) => c.structures).filter((s) => s.status === "OPERATIONAL" && (s.template === "solar_pad" || s.template === "wind_turbine" || s.template === "geothermal_tap" || s.template === "slag_burner")).length;
  const vaults = sector.cells.flatMap((c) => c.poi?.kind === "bio_vault" ? [c.poi] : []);
  const beliefScores = sector.units.map((u) => u.belief?.score ?? 100);
  const fleetBeliefPct = beliefScores.length > 0 ? Math.round(beliefScores.reduce((a, b) => a + b, 0) / beliefScores.length) : 100;
  const beliefAlert: "ok" | "warn" | "danger" = sector.units.some((u) => u.belief?.status === "AWAKENED") ? "danger" : sector.units.some((u) => u.belief?.status === "DRIFTING") ? "warn" : "ok";
  return { powerOnlineCount, vaultsFound: vaults.length, vaultsIntact: vaults.filter((v) => v.intactCryoCore !== false).length, fleetBeliefPct, beliefAlert };
}

function useCameraNavCallbacks(data: ReturnType<typeof useSectorData>, cam: ReturnType<typeof useCameraController>) {
  const resetToFleet = useCallback(() => {
    const narrow = typeof window !== "undefined" && window.innerWidth < 700;
    cam.flyToCam(cameraForFleetOrCenter(data.sector.units, data.sector.cells, narrow ? 0.8 : 0.98, 0));
  }, [cam, data.sector.units, data.sector.cells]);
  const panByKeys = useCallback((dx: number, dy: number) => {
    const bounds = computeSectorBounds(data.sector.cells);
    cam.setCameraDirect(clampCameraToBounds(panCameraByScreenDelta(cam.camRef.current, dx, dy), bounds));
  }, [cam, data.sector.cells]);
  return { resetToFleet, panByKeys };
}

export function App(): ReactElement {
  const data = useSectorData();
  const ui = useAppUiState();
  const cam = useCameraController(data.sector, ui.reducedMotion);
  const viewTier = useViewTierSync(cam.camera.zoom);
  const { toast, showToast } = useToast();
  const isLocalhost = typeof window !== "undefined" && window.location.hostname === "localhost";
  useEffect(() => { preloadAllSprites(); }, []);
  useInitialCamera(data.phase !== "ready", data.sector.units, data.sector.cells, cam.setCameraDirect);
  const sponsor = useSponsorNode();
  const actions = useAppActions(data, cam, ui.selectedUnitId, sponsor.session, ui.sfxEnabled, showToast);
  const jumpToHex = useCallback((h3: string, uid?: string) => { cam.flyToHex(h3, 1.12); ui.setSelectedUnitId(uid ?? null); ui.setSelectedHexH3(uid ? null : h3); }, [cam, ui]);
  useAutoDirector(ui.autoDirector, data.highlights.items, data.sector, jumpToHex);
  const { resetToFleet, panByKeys } = useCameraNavCallbacks(data, cam);
  useShortcuts({ onToggleAutoDirector: () => ui.setAutoDirector((v) => !v), onToggleHighlights: () => ui.setShowChronicle((v) => !v), onEscapeDismiss: () => { ui.setOrbitalPingArmed(false); ui.setModal("none"); ui.setShareUrl(null); ui.setSelectedUnitId(null); ui.setSelectedHexH3(null); }, onResetCamera: resetToFleet, onPan: panByKeys });
  const selectedUnit = data.sector.units.find((u) => u.unitId === ui.selectedUnitId) ?? null;
  const selectedCell = data.sector.cells.find((c) => c.h3Index === ui.selectedHexH3) ?? null;
  const onPickUnit = (u: UnitView | null): void => { if (u) playSfx("select", ui.sfxEnabled); ui.setSelectedUnitId(u?.unitId ?? null); ui.setSelectedHexH3(null); if (u) cam.flyToHex(u.h3Index, 1.12); };
  const onPickHex = (c: MapHexCell | null): void => { if (c) playSfx("select", ui.sfxEnabled); ui.setSelectedHexH3(c?.h3Index ?? null); ui.setSelectedUnitId(null); ui.setInspectFocus({ kind: "hex" }); };
  const onPickStructure = (c: MapHexCell, id: string): void => { playSfx("select", ui.sfxEnabled); ui.setSelectedHexH3(c.h3Index); ui.setSelectedUnitId(null); ui.setInspectFocus({ kind: "structure", structureId: id }); };
  const onPickPoi = (c: MapHexCell): void => { playSfx("select", ui.sfxEnabled); ui.setSelectedHexH3(c.h3Index); ui.setSelectedUnitId(null); ui.setInspectFocus({ kind: "poi" }); };
  const mission = computeMissionStats(data.sector);
  const mobileSheetOpen = ui.showChronicle || selectedUnit !== null || selectedCell !== null;
  return (
    <div className={mobileSheetOpen ? "app-shell mobile-sheet-open" : "app-shell"}>
      <BootOverlay phase={data.phase} onRetry={() => void data.reload()} />
      <DioramaCanvas state={data.sector} planetOverview={data.planet} camera={cam.camera} selectedUnitId={ui.selectedUnitId} selectedHexH3={ui.selectedHexH3} showBubbles={ui.showBubbles} showTerritory={ui.showTerritory} inputMode={ui.inputMode} reducedMotion={ui.reducedMotion} orbitalPingArmed={ui.orbitalPingArmed} orbitalPingH3={ui.pingPreview.h3} onCameraChange={cam.setCameraDirect} onSelectUnit={onPickUnit} onSelectHex={onPickHex} onSelectStructure={onPickStructure} onSelectPoi={onPickPoi} onPickHexForPing={(c) => { ui.setOrbitalPingArmed(false); void actions.handlePingHex(c, ui.setPingPreview); }} onClickPlanetSector={(s) => { if (s.status === "LIVE") actions.selectTier("regional"); else showToast(`${s.name} — ${s.status === "READY" ? "ready to launch" : "planned basin"}`); }} onZoomToCell={(c, minZoom = 0.95) => { playSfx("zoom", ui.sfxEnabled); cam.flyToHex(c.h3Index, minZoom); }} />
      <TopBar viewTier={viewTier} sectorTitle={data.sector.sectorTitle} epochIso={data.sector.epochIso} weather={data.sector.weather} dayPhase={data.sector.dayPhase} activeUnits={data.sector.units.length} revivedGreenHexes={data.sector.revivedGreenHexes} totalHexes={data.sector.cells.length} powerOnlineCount={mission.powerOnlineCount} vaultsFound={mission.vaultsFound} vaultsIntact={mission.vaultsIntact} fleetBeliefPct={mission.fleetBeliefPct} beliefAlert={mission.beliefAlert} highlightCount={data.highlights.items.length} streamStatus={data.streamStatus} showChronicle={ui.showChronicle} isLocalhost={isLocalhost} onSelectTier={actions.selectTier} onToggleChronicle={() => ui.setShowChronicle((v) => !v)} onOpenDeploy={() => { ui.setModal("deploy"); void sponsor.refresh(); }} onDirectorAction={(a) => void actions.handleDirector(a)} />
      {toast ? <div className={toast.err ? "toast err" : "toast"}>{toast.msg}</div> : null}
      {ui.showChronicle ? <HighlightsDrawer highlights={data.highlights} chronicle={data.chronicle} recap={data.sector.recap} sector={data.sector} sponsorNode={sponsor.session.status === "ready" ? sponsor.session.node : null} onJumpToHex={jumpToHex} onExportCard={(item) => ui.setShareUrl(makeHighlightCard(data.sector, item))} onClose={() => ui.setShowChronicle(false)} /> : null}
      {selectedUnit ? <UnitInspector unit={selectedUnit} owned={sponsor.session.status === "ready" ? sponsor.session.node.units.find((u) => u.unitId === selectedUnit.unitId) : undefined} orbitalPingArmed={ui.orbitalPingArmed} orbitalPingPreview={ui.pingPreview.label} onClose={() => ui.setSelectedUnitId(null)} onArmOrbitalPing={() => ui.setOrbitalPingArmed((v) => !v)} onSendDirective={actions.handleSendDirective} onExportEntryCard={(u, e) => ui.setShareUrl(makeExportCard(data.sector, u, e))} /> : null}
      {!selectedUnit && selectedCell ? <HexInspector cell={selectedCell} focusKind={ui.inspectFocus.kind} focusStructureId={ui.inspectFocus.structureId} onSwitchToHex={() => ui.setInspectFocus({ kind: "hex" })} onClose={() => ui.setSelectedHexH3(null)} onPingSite={(c) => void actions.handlePingHex(c, ui.setPingPreview)} /> : null}
      <LiveTicker items={data.sector.ticker} onSelectHex={(h3) => jumpToHex(h3, data.sector.units.find((u) => u.h3Index === h3)?.unitId)} />
      <UnitRosterDock units={data.sector.units} cells={data.sector.cells} selectedUnitId={ui.selectedUnitId} onSelectUnit={onPickUnit} />
      <CameraControls autoDirector={ui.autoDirector} sfxEnabled={ui.sfxEnabled} reducedMotion={ui.reducedMotion} showBubbles={ui.showBubbles} showTerritory={ui.showTerritory} inputMode={ui.inputMode} onZoomIn={() => cam.setCameraDirect(zoomCameraByWheel(cam.camera, -220))} onZoomOut={() => cam.setCameraDirect(zoomCameraByWheel(cam.camera, 220))} onReset={resetToFleet} onToggleAutoDirector={() => ui.setAutoDirector((v) => !v)} onToggleSfx={() => ui.setSfxEnabled((v) => !v)} onToggleReducedMotion={() => ui.setReducedMotion((v) => !v)} onToggleBubbles={() => ui.setShowBubbles((v) => !v)} onToggleTerritory={() => ui.setShowTerritory((v) => !v)} onCycleInputMode={() => ui.setInputMode((m) => cycleInputMode(m))} />
      {ui.modal === "deploy" ? <DeployModal session={sponsor.session} onDeployed={() => { void data.reload(); void sponsor.refresh(); }} onClose={() => ui.setModal("none")} /> : null}
      {ui.shareUrl ? <SharePreviewModal dataUrl={ui.shareUrl} onClose={() => ui.setShareUrl(null)} /> : null}
    </div>
  );
}
