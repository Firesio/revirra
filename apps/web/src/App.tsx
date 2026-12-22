import { useCallback, useEffect, useState, type ReactElement } from "react";
import { playSfx } from "./audio-fx.js";
import { clampCameraToBounds, computeSectorBounds, panCameraByScreenDelta, resolveViewTier, zoomCameraByWheel } from "./camera.js";
import { BootOverlay } from "./components/BootOverlay.js";
import { CameraControls, type ViewSettings } from "./components/CameraControls.js";
import { DioramaCanvas } from "./components/DioramaCanvas.js";
import { EmptyFleet } from "./components/EmptyFleet.js";
import { HexInspector } from "./components/HexInspector.js";
import { HighlightsDrawer } from "./components/HighlightsDrawer.js";
import { LiveTicker } from "./components/LiveTicker.js";
import { type MapCamera, useAutoDirector, useMapCamera, useOpeningView } from "./components/map-camera.js";
import { DeployModal, SharePreviewModal } from "./components/Modals.js";
import { textScaleOf, useTextSize } from "./components/text-size.js";
import { type DirectorAction, type MissionFigures, TopActions, WorldHud } from "./components/TopBar.js";
import { UnitInspector } from "./components/UnitInspector.js";
import { isCompactRoster, UnitRosterDock } from "./components/UnitRosterDock.js";
import { SpectatorDiffStream, applySubtickDiff, fetchPlanetOverview, fetchSectorSnapshots, postDevAdvance, postDevEvent } from "./data-client.js";
import { formatLandmark } from "./display-format.js";
import { EMPTY_CHRONICLE, EMPTY_HIGHLIGHTS, EMPTY_SECTOR } from "./empty-sector.js";
import { fallbackPlanetOverview } from "./planet-data.js";
import { exportShareCardPng } from "./share-card-export.js";
import { dispatchKeyboardShortcut } from "./shortcuts.js";
import { postSponsorDirective, postSponsorPing, type SponsorSession } from "./sponsor-client.js";
import { preloadAllSprites } from "./sprite-atlas.js";
import type { ChronicleSnapshot, HighlightItem, HighlightsSnapshot, MapHexCell, PlanetOverview, SectorBootstrap, ThoughtRadioEntry, UnitView, ViewTier } from "./types.js";
import { useSponsorNode } from "./use-sponsor-node.js";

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

function useToast(): { toast: { msg: string; err?: boolean } | null; showToast: (msg: string, err?: boolean) => void } {
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    window.setTimeout(() => setToast(null), 2800);
  }, []);
  return { toast, showToast };
}

function useViewTierSync(zoom: number, split: number): ViewTier {
  const [tier, setTier] = useState<ViewTier>(() => resolveViewTier(zoom, split));
  useEffect(() => { setTier((prev) => resolveViewTier(zoom, split, prev)); }, [zoom, split]);
  return tier;
}

function ownedUnitId(session: SponsorSession, unitId: string | null): string | undefined {
  return session.status === "ready" && unitId !== null && session.node.units.some((u) => u.unitId === unitId) ? unitId : undefined;
}

type SectorData = ReturnType<typeof useSectorData>;
type Toaster = (msg: string, err?: boolean) => void;

function useSponsorActions(data: SectorData, ui: UiState, sponsor: SponsorSession, showToast: Toaster) {
  const sfx = ui.settings.sfxEnabled;
  const sendDirective = async (unitId: string, text: string): Promise<void> => {
    const res = await postSponsorDirective(unitId, text);
    if (res.ok) { playSfx("send", sfx); showToast("Directive transmitted over relay"); await data.reload(); }
    else showToast(res.status === 401 ? "Sign in required to send directives" : res.status === 403 ? "That chassis is not on your node" : "Directive failed", true);
  };
  const pingHex = async (cell: MapHexCell): Promise<void> => {
    ui.setOrbitalPingArmed(false);
    const label = formatLandmark(cell);
    const res = await postSponsorPing(cell.h3Index, ownedUnitId(sponsor, ui.selectedUnitId), `Survey ${label}`);
    if (res.ok) { playSfx("ping", sfx); ui.setPingPreview({ h3: cell.h3Index, label }); showToast(`Orbital ping sent to ${label}`); await data.reload(); }
    else showToast(res.status === 401 ? "Sign in required to ping" : res.status === 404 ? "Deploy a chassis first" : "Ping failed", true);
  };
  const runDirector = async (action: DirectorAction): Promise<void> => {
    const res = action === "advance_15m" ? await postDevAdvance(5) : action === "advance_1h" ? await postDevAdvance(20) : await postDevEvent({ kind: action, phase: "active", duration_min: action === "orbital_debris_reentry" ? 60 : 240 });
    if (res.ok) { showToast(`Director: ${action.replace(/_/g, " ")}`); await data.reload(); }
    else showToast("Director action failed", true);
  };
  return { sendDirective, pingHex, runDirector };
}

type Focus = { readonly kind: "none" } | { readonly kind: "unit"; readonly unitId: string } | { readonly kind: "hex" | "poi"; readonly h3: string } | { readonly kind: "structure"; readonly h3: string; readonly structureId: string };

function useUiState() {
  const [focus, setFocus] = useState<Focus>({ kind: "none" });
  const [showChronicle, setShowChronicle] = useState(false);
  const [autoDirector, setAutoDirector] = useState(false);
  const [textSize, setTextSize] = useTextSize();
  const [view, setView] = useState<Omit<ViewSettings, "textSize">>(() => ({ showBubbles: true, showTerritory: true, sfxEnabled: false, inputMode: "auto", reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches }));
  const [connectOpen, setConnectOpen] = useState(false);
  const [orbitalPingArmed, setOrbitalPingArmed] = useState(false);
  const [pingPreview, setPingPreview] = useState<{ h3: string | null; label: string | null }>({ h3: null, label: null });
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const changeSettings = useCallback(({ textSize: size, ...patch }: Partial<ViewSettings>) => {
    if (size) setTextSize(size);
    setView((prev) => ({ ...prev, ...patch }));
  }, [setTextSize]);
  /** Esc closes what lies on top: a dialog first, then every open panel. */
  const dismiss = (): void => {
    if (connectOpen || shareUrl) { setConnectOpen(false); setShareUrl(null); return; }
    setOrbitalPingArmed(false); setFocus({ kind: "none" }); setShowChronicle(false);
  };
  const selectedUnitId = focus.kind === "unit" ? focus.unitId : null;
  const selectedHexH3 = focus.kind === "none" || focus.kind === "unit" ? null : focus.h3;
  return { focus, setFocus, selectedUnitId, selectedHexH3, showChronicle, setShowChronicle, autoDirector, setAutoDirector, settings: { ...view, textSize }, changeSettings, connectOpen, setConnectOpen, orbitalPingArmed, setOrbitalPingArmed, pingPreview, setPingPreview, shareUrl, setShareUrl, dismiss };
}

type UiState = ReturnType<typeof useUiState>;

const POWER_TEMPLATES: readonly string[] = ["solar_pad", "wind_turbine", "geothermal_tap", "slag_burner"];

function computeMissionStats(sector: SectorBootstrap): MissionFigures {
  const vaults = sector.cells.flatMap((c) => c.poi?.kind === "bio_vault" ? [c.poi] : []);
  const scores = sector.units.map((u) => u.belief?.score ?? 100);
  return {
    powerOnline: sector.cells.flatMap((c) => c.structures).filter((s) => s.status === "OPERATIONAL" && POWER_TEMPLATES.includes(s.template)).length,
    vaultsFound: vaults.length,
    vaultsIntact: vaults.filter((v) => v.intactCryoCore !== false).length,
    beliefPct: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 100,
    beliefAlert: sector.units.some((u) => u.belief?.status === "AWAKENED") ? "danger" : sector.units.some((u) => u.belief?.status === "DRIFTING") ? "warn" : "ok",
  };
}

interface Shell {
  readonly data: SectorData;
  readonly ui: UiState;
  readonly cam: MapCamera;
  readonly session: SponsorSession;
  readonly actions: ReturnType<typeof useSponsorActions>;
  readonly jumpTo: (h3: string, unitId?: string) => void;
}

function MapView(props: Shell & { readonly showToast: Toaster }): ReactElement {
  const { data, ui, cam } = props;
  const { settings } = ui;
  const pick = (focus: Focus): void => { if (focus.kind !== "none") playSfx("select", settings.sfxEnabled); ui.setFocus(focus); };
  return (
    <DioramaCanvas
      state={data.sector} planetOverview={data.planet} camera={cam.camera} split={cam.split} textScale={textScaleOf(settings.textSize)}
      selectedUnitId={ui.selectedUnitId} selectedHexH3={ui.selectedHexH3} showBubbles={settings.showBubbles} showTerritory={settings.showTerritory}
      inputMode={settings.inputMode} reducedMotion={settings.reducedMotion} orbitalPingArmed={ui.orbitalPingArmed} orbitalPingH3={ui.pingPreview.h3}
      onCameraChange={cam.setCameraDirect}
      onSelectUnit={(u) => { pick(u ? { kind: "unit", unitId: u.unitId } : { kind: "none" }); if (u) cam.flyToHex(u.h3Index, 1.12); }}
      onSelectHex={(c) => pick(c ? { kind: "hex", h3: c.h3Index } : { kind: "none" })}
      onSelectStructure={(c, structureId) => pick({ kind: "structure", h3: c.h3Index, structureId })}
      onSelectPoi={(c) => pick({ kind: "poi", h3: c.h3Index })}
      onPickHexForPing={(c) => void props.actions.pingHex(c)}
      onClickPlanetSector={(s) => { if (s.status === "LIVE") cam.flyToTier("regional"); else props.showToast(`${s.name}: ${s.status === "READY" ? "ready to launch" : "planned basin"}`); }}
      onZoomToCell={(c, minZoom = 0.95) => { playSfx("zoom", settings.sfxEnabled); cam.flyToHex(c.h3Index, minZoom); }}
    />
  );
}

function LeftColumn(props: Shell & { readonly viewTier: ViewTier }): ReactElement {
  const { data, ui, cam, session } = props;
  const selectTier = (tier: ViewTier): void => { playSfx("zoom", ui.settings.sfxEnabled); cam.flyToTier(tier); };
  return (
    <div className="hud-col hud-col-left">
      <WorldHud viewTier={props.viewTier} sector={data.sector} planet={data.planet} mission={computeMissionStats(data.sector)} streamStatus={data.streamStatus} onSelectTier={selectTier} />
      {ui.showChronicle ? <HighlightsDrawer highlights={data.highlights} chronicle={data.chronicle} sector={data.sector} sponsorNode={session.status === "ready" ? session.node : null} onJumpToHex={props.jumpTo} onExportCard={(item) => ui.setShareUrl(makeHighlightCard(data.sector, item))} onClose={() => ui.setShowChronicle(false)} /> : null}
      {props.viewTier === "earth" ? null : <LiveTicker items={data.sector.ticker} onSelectHex={(h3) => props.jumpTo(h3, data.sector.units.find((u) => u.h3Index === h3)?.unitId)} />}
    </div>
  );
}

function FocusPanel(props: Shell): ReactElement | null {
  const { data, ui, session, actions } = props;
  const { focus } = ui;
  const close = (): void => ui.setFocus({ kind: "none" });
  if (focus.kind === "none") return null;
  if (focus.kind === "unit") {
    const unit = data.sector.units.find((u) => u.unitId === focus.unitId);
    if (!unit) return null;
    const owned = session.status === "ready" ? session.node.units.find((u) => u.unitId === unit.unitId) : undefined;
    return <UnitInspector unit={unit} owned={owned} orbitalPingArmed={ui.orbitalPingArmed} orbitalPingPreview={ui.pingPreview.label} onClose={close} onArmOrbitalPing={() => ui.setOrbitalPingArmed((v) => !v)} onSendDirective={actions.sendDirective} onExportEntryCard={(u, e) => ui.setShareUrl(makeExportCard(data.sector, u, e))} />;
  }
  const cell = data.sector.cells.find((c) => c.h3Index === focus.h3);
  if (!cell) return null;
  return <HexInspector cell={cell} units={data.sector.units} focusKind={focus.kind} focusStructureId={focus.kind === "structure" ? focus.structureId : null} onSwitchToHex={() => ui.setFocus({ kind: "hex", h3: focus.h3 })} onClose={close} onPingSite={(c) => void actions.pingHex(c)} />;
}

function RightColumn(props: Shell & { readonly onOpenConnect: () => void }): ReactElement {
  const { data, ui, cam } = props;
  return (
    <div className="hud-col hud-col-right">
      <TopActions highlightCount={data.highlights.items.length} showChronicle={ui.showChronicle} isLocalhost={window.location.hostname === "localhost"} onToggleChronicle={() => ui.setShowChronicle((v) => !v)} onOpenConnect={props.onOpenConnect} onDirectorAction={(a) => void props.actions.runDirector(a)} />
      <FocusPanel {...props} />
      <CameraControls autoDirector={ui.autoDirector} settings={ui.settings} onChangeSettings={ui.changeSettings} onZoomIn={() => cam.setCameraDirect(zoomCameraByWheel(cam.camera, -220))} onZoomOut={() => cam.setCameraDirect(zoomCameraByWheel(cam.camera, 220))} onReset={() => cam.flyToTier("tactical")} onToggleAutoDirector={() => ui.setAutoDirector((v) => !v)} />
    </div>
  );
}

function useMapShortcuts(ui: UiState, cam: MapCamera, sector: SectorBootstrap): void {
  useShortcuts({
    onToggleAutoDirector: () => ui.setAutoDirector((v) => !v),
    onToggleHighlights: () => ui.setShowChronicle((v) => !v),
    onEscapeDismiss: ui.dismiss,
    onResetCamera: () => cam.flyToTier("tactical"),
    onPan: (dx, dy) => cam.setCameraDirect(clampCameraToBounds(panCameraByScreenDelta(cam.camRef.current, dx, dy), computeSectorBounds(sector.cells))),
  });
}

/** The roster and its height class, or what stands in for it when nobody is down there. */
function FleetDock(props: Shell & { readonly viewTier: ViewTier; readonly onOpenConnect: () => void }): ReactElement | null {
  const { data, ui, session } = props;
  if (props.viewTier === "earth" || data.phase !== "ready") return null;
  if (data.sector.units.length === 0) return ui.showChronicle || ui.focus.kind !== "none" ? null : <EmptyFleet onConnect={props.onOpenConnect} />;
  const ownedIds = session.status === "ready" ? session.node.units.map((u) => u.unitId) : [];
  return <UnitRosterDock units={data.sector.units} cells={data.sector.cells} selectedUnitId={ui.selectedUnitId} ownedIds={ownedIds} onSelectUnit={(u) => { playSfx("select", ui.settings.sfxEnabled); props.jumpTo(u.h3Index, u.unitId); }} />;
}

function shellClass(ui: UiState, viewTier: ViewTier, unitCount: number): string {
  const roster = viewTier === "earth" || unitCount === 0 ? "roster-none" : isCompactRoster(unitCount) ? "roster-compact" : "";
  return ["app-shell", roster, ui.showChronicle || ui.focus.kind !== "none" ? "sheet-open" : ""].filter(Boolean).join(" ");
}

export function App(): ReactElement {
  const data = useSectorData();
  const ui = useUiState();
  const cam = useMapCamera(data.sector, ui.settings.reducedMotion);
  const viewTier = useViewTierSync(cam.camera.zoom, cam.split);
  const { toast, showToast } = useToast();
  const sponsor = useSponsorNode();
  const actions = useSponsorActions(data, ui, sponsor.session, showToast);
  const jumpTo = (h3: string, unitId?: string): void => { cam.flyToHex(h3, 1.12); ui.setFocus(unitId ? { kind: "unit", unitId } : { kind: "hex", h3 }); };
  useEffect(() => { preloadAllSprites(); }, []);
  useOpeningView(data.phase === "ready", data.sector, cam.setCameraDirect);
  useAutoDirector(ui.autoDirector, data.highlights.items, data.sector, jumpTo);
  useMapShortcuts(ui, cam, data.sector);
  const shell: Shell = { data, ui, cam, session: sponsor.session, actions, jumpTo };
  const openConnect = (): void => { ui.setConnectOpen(true); void sponsor.refresh(); };
  return (
    <div className={shellClass(ui, viewTier, data.sector.units.length)}>
      <BootOverlay phase={data.phase} onRetry={() => void data.reload()} />
      <MapView {...shell} showToast={showToast} />
      <LeftColumn {...shell} viewTier={viewTier} />
      <FleetDock {...shell} viewTier={viewTier} onOpenConnect={openConnect} />
      <RightColumn {...shell} onOpenConnect={openConnect} />
      {toast ? <div className={toast.err ? "toast err" : "toast"}>{toast.msg}</div> : null}
      {ui.connectOpen ? <DeployModal session={sponsor.session} onDeployed={() => { void data.reload(); void sponsor.refresh(); }} onClose={() => ui.setConnectOpen(false)} /> : null}
      {ui.shareUrl ? <SharePreviewModal dataUrl={ui.shareUrl} onClose={() => ui.setShareUrl(null)} /> : null}
    </div>
  );
}
