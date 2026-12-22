import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import {
  createFlyToTarget,
  pickAutoDirectorTarget,
  stepCameraFly,
  type CameraFlyTarget,
} from "./camera.js";
import { DioramaCanvas } from "./components/DioramaCanvas.js";
import { HighlightsDrawer } from "./components/HighlightsDrawer.js";
import { LiveTicker } from "./components/LiveTicker.js";
import { DeployModal, RecapModal, SharePreviewModal } from "./components/Modals.js";
import { TopBar } from "./components/TopBar.js";
import { UnitInspector } from "./components/UnitInspector.js";
import { SpectatorDiffStream, applySubtickDiff, fetchSectorSnapshots } from "./data-client.js";
import { createDemoBootstrap, createDemoChronicle, createDemoHighlights } from "./demo-sector.js";
import { axialToWorld, cameraForSectorCenter, type CameraState } from "./renderer-geometry.js";
import { exportShareCardPng } from "./share-card-export.js";
import { dispatchKeyboardShortcut } from "./shortcuts.js";
import type {
  ChronicleSnapshot,
  HighlightItem,
  HighlightsSnapshot,
  MapHexCell,
  SectorBootstrap,
  ThoughtRadioEntry,
  UnitView,
} from "./types.js";

function initialCamera(): CameraState {
  const center = axialToWorld(7, 5);
  return { x: center.x, y: center.y, zoom: 0.92 };
}

function sendDirectiveOptimistic(state: SectorBootstrap, unitId: string, text: string): SectorBootstrap {
  return {
    ...state,
    units: state.units.map((u) =>
      u.unitId !== unitId || u.relayCharges <= 0
        ? u
        : {
            ...u,
            relayCharges: u.relayCharges - 1,
            directives: [
              { id: `dir-local-${String(u.directives.length + 1)}`, sentAt: state.epochIso.replace("T", " ").slice(0, 16) + " UTC", text, status: "PENDING", reason: "In transit over Solar System relay (~24m delay)." },
              ...u.directives,
            ],
          },
    ),
  };
}

function useSectorLiveData(): {
  sector: SectorBootstrap;
  setSector: React.Dispatch<React.SetStateAction<SectorBootstrap>>;
  highlights: HighlightsSnapshot;
  chronicle: ChronicleSnapshot;
  usedDemoFallback: boolean;
  streamStatus: "connecting" | "live" | "offline";
} {
  const [sector, setSector] = useState<SectorBootstrap>(createDemoBootstrap);
  const [highlights, setHighlights] = useState<HighlightsSnapshot>(createDemoHighlights);
  const [chronicle, setChronicle] = useState<ChronicleSnapshot>(createDemoChronicle);
  const [usedDemoFallback, setUsedDemoFallback] = useState(true);
  const [streamStatus, setStreamStatus] = useState<"connecting" | "live" | "offline">("offline");

  useEffect(() => {
    let active = true;
    let stream: SpectatorDiffStream | null = null;
    void fetchSectorSnapshots("/cdn", "s01-sf-bay").then((snap) => {
      if (!active) return;
      setSector(snap.bootstrap);
      setHighlights(snap.highlights);
      setChronicle(snap.chronicle);
      setUsedDemoFallback(snap.usedDemoFallback);
      if (!snap.usedDemoFallback && typeof window !== "undefined") {
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        stream = new SpectatorDiffStream({
          wsUrl: `${proto}//${window.location.host}/ws/spectator?sector=s01-sf-bay`,
          onDiff: (diff) => setSector((prev) => applySubtickDiff(prev, diff)),
          onStatus: setStreamStatus,
        });
        stream.start();
      }
    });
    return () => { active = false; stream?.stop(); };
  }, []);

  return { sector, setSector, highlights, chronicle, usedDemoFallback, streamStatus };
}

function useSmoothCamera(sector: SectorBootstrap, reducedMotion: boolean): {
  camera: CameraState;
  setCameraDirect: (next: CameraState) => void;
  flyToHex: (h3Index: string) => void;
} {
  const [camera, setCamera] = useState<CameraState>(initialCamera);
  const flyRef = useRef<CameraFlyTarget | null>(null);
  const camRef = useRef<CameraState>(camera);
  camRef.current = camera;

  useEffect(() => {
    let rafId = 0;
    const tick = (nowMs: number): void => {
      if (flyRef.current !== null) {
        const stepped = stepCameraFly(flyRef.current, nowMs);
        setCamera(stepped.camera);
        if (stepped.done) flyRef.current = null;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const setCameraDirect = useCallback((next: CameraState): void => {
    flyRef.current = null;
    setCamera(next);
  }, []);

  const flyToHex = useCallback(
    (h3Index: string): void => {
      const res = createFlyToTarget(camRef.current, sector, h3Index, performance.now(), reducedMotion);
      flyRef.current = res.fly;
      if (res.fly === null) setCamera(res.camera);
    },
    [sector, reducedMotion],
  );

  return { camera, setCameraDirect, flyToHex };
}

function useAutoDirector(
  enabled: boolean,
  items: readonly HighlightItem[],
  sector: SectorBootstrap,
  onFocus: (h3: string, unitId?: string) => void,
): void {
  const visitedRef = useRef<string[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const step = (): void => {
      const target = pickAutoDirectorTarget(sector, items, visitedRef.current);
      if (target === null) return;
      visitedRef.current = [...visitedRef.current.slice(-4), target.h3Index];
      onFocus(target.h3Index, target.unitId);
    };
    step();
    const id = window.setInterval(step, 6000);
    return () => window.clearInterval(id);
  }, [enabled, items, sector, onFocus]);
}

function exportHighlightCard(item: HighlightItem): string | null {
  return exportShareCardPng({
    callsign: item.callsign ?? "SECTOR-01",
    modelShort: item.modelShort ?? "House Core",
    locationLabel: `h3:${item.h3Index}`,
    epochLabel: item.epochLabel,
    thought: item.thought ?? item.summary,
    radio: item.radio ?? item.title,
    radioChannel: item.radioChannel,
  });
}

function exportEntryCard(unit: UnitView, entry: ThoughtRadioEntry): string | null {
  return exportShareCardPng({
    callsign: unit.callsign,
    modelShort: unit.modelShort,
    locationLabel: entry.locationLabel,
    epochLabel: entry.epochLabel,
    thought: entry.thought,
    radio: entry.radio ?? "",
    radioChannel: entry.radioChannel,
  });
}

interface AppOverlaysProps {
  readonly sector: SectorBootstrap;
  readonly highlights: HighlightsSnapshot;
  readonly chronicle: ChronicleSnapshot;
  readonly selectedUnit: UnitView | null;
  readonly showHighlights: boolean;
  readonly showRecap: boolean;
  readonly showDeploy: boolean;
  readonly orbitalPingArmed: boolean;
  readonly orbitalPingPreview: string | null;
  readonly shareCardUrl: string | null;
  readonly onJump: (h3: string, uid?: string) => void;
  readonly onCloseHighlights: () => void;
  readonly onCloseUnit: () => void;
  readonly onArmPing: () => void;
  readonly onDirective: (uid: string, txt: string) => void;
  readonly onShareUrl: (url: string | null) => void;
  readonly onCloseRecap: () => void;
  readonly onCloseDeploy: () => void;
}

function AppOverlays(props: AppOverlaysProps): ReactElement {
  return (
    <>
      {props.showHighlights ? (
        <HighlightsDrawer highlights={props.highlights} chronicle={props.chronicle} onJumpToHex={props.onJump} onExportCard={(item) => props.onShareUrl(exportHighlightCard(item))} onClose={props.onCloseHighlights} />
      ) : null}
      <LiveTicker items={props.sector.ticker} onSelectHex={(h3) => props.onJump(h3)} />
      {props.selectedUnit !== null ? (
        <UnitInspector unit={props.selectedUnit} orbitalPingArmed={props.orbitalPingArmed} orbitalPingPreview={props.orbitalPingPreview} onClose={props.onCloseUnit} onArmOrbitalPing={props.onArmPing} onSendDirective={props.onDirective} onExportEntryCard={(u, e) => props.onShareUrl(exportEntryCard(u, e))} />
      ) : null}
      {props.showRecap ? (
        <RecapModal recap={props.sector.recap} onJumpToHex={(h3) => { props.onJump(h3); props.onCloseRecap(); }} onClose={props.onCloseRecap} />
      ) : null}
      {props.showDeploy ? <DeployModal onClose={props.onCloseDeploy} /> : null}
      {props.shareCardUrl !== null ? <SharePreviewModal dataUrl={props.shareCardUrl} onClose={() => props.onShareUrl(null)} /> : null}
    </>
  );
}

function useAppShortcuts(handlers: {
  readonly onToggleAutoDirector: () => void;
  readonly onToggleHighlights: () => void;
  readonly onEscapeDismiss: () => void;
  readonly onResetCamera: () => void;
}): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const action = dispatchKeyboardShortcut(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          targetTagName: target?.tagName,
          isContentEditable: target?.isContentEditable,
        },
        handlers,
      );
      if (action === "toggle_auto_director") e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlers]);
}

function makePingPayload(cell: MapHexCell): { coord: string; tickerItem: SectorBootstrap["ticker"][number] } {
  const coord = `${cell.lat.toFixed(4)}°N, ${Math.abs(cell.lon).toFixed(4)}°W (${cell.explored ? cell.biome : "FOG"}) // h3:${cell.h3Index}`;
  return {
    coord,
    tickerItem: { id: `ping-${String(Date.now())}`, epochLabel: "PING", text: `Orbital Ping → ${coord}`, h3Index: cell.h3Index, severity: "info" },
  };
}

function useAutoCenter(usedDemoFallback: boolean, cells: SectorBootstrap["cells"], setCameraDirect: (next: CameraState) => void): void {
  const centeredRef = useRef(false);
  useEffect(() => {
    if (!usedDemoFallback && !centeredRef.current && cells.length > 0) {
      centeredRef.current = true;
      setCameraDirect(cameraForSectorCenter(cells, 1.05));
    }
  }, [usedDemoFallback, cells, setCameraDirect]);
}

export function App(): ReactElement {
  const { sector, setSector, highlights, chronicle, usedDemoFallback, streamStatus } = useSectorLiveData();
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>("unit-01");
  const [showHighlights, setShowHighlights] = useState(true);
  const [autoDirector, setAutoDirector] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [modal, setModal] = useState<"none" | "recap" | "deploy">("none");
  const [orbitalPingArmed, setOrbitalPingArmed] = useState(false);
  const [pingState, setPingState] = useState<{ h3: string | null; preview: string | null }>({ h3: null, preview: null });
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null);
  const { camera, setCameraDirect, flyToHex } = useSmoothCamera(sector, reducedMotion);
  useAutoCenter(usedDemoFallback, sector.cells, setCameraDirect);

  const jumpToHex = useCallback((h3: string, uid?: string): void => {
    flyToHex(h3);
    if (uid !== undefined) setSelectedUnitId(uid);
  }, [flyToHex]);
  useAutoDirector(autoDirector, highlights.items, sector, jumpToHex);
  useAppShortcuts({
    onToggleAutoDirector: () => setAutoDirector((v) => !v),
    onToggleHighlights: () => setShowHighlights((v) => !v),
    onEscapeDismiss: () => { setOrbitalPingArmed(false); setModal("none"); setShareCardUrl(null); setSelectedUnitId(null); },
    onResetCamera: () => setCameraDirect(cameraForSectorCenter(sector.cells, 1.05)),
  });
  const handlePingHex = (cell: MapHexCell): void => {
    const { coord, tickerItem } = makePingPayload(cell);
    setPingState({ h3: cell.h3Index, preview: coord });
    setOrbitalPingArmed(false);
    setSector((prev) => ({ ...prev, ticker: [tickerItem, ...prev.ticker] }));
  };

  return (
    <div className="app-shell">
      <DioramaCanvas state={sector} camera={camera} selectedUnitId={selectedUnitId} reducedMotion={reducedMotion} orbitalPingArmed={orbitalPingArmed} orbitalPingH3={pingState.h3} onCameraChange={setCameraDirect} onSelectUnit={(u) => setSelectedUnitId(u?.unitId ?? null)} onPickHexForPing={handlePingHex} />
      <TopBar sectorTitle={sector.sectorTitle} epochIso={sector.epochIso} weather={sector.weather} dayPhase={sector.dayPhase} activeUnits={sector.units.length} revivedGreenHexes={sector.revivedGreenHexes} streamStatus={streamStatus} usedDemoFallback={usedDemoFallback} autoDirector={autoDirector} showHighlights={showHighlights} reducedMotion={reducedMotion} onToggleHighlights={() => setShowHighlights((v) => !v)} onToggleAutoDirector={() => setAutoDirector((v) => !v)} onToggleReducedMotion={() => setReducedMotion((v) => !v)} onOpenRecap={() => setModal("recap")} onOpenDeploy={() => setModal("deploy")} />
      <AppOverlays sector={sector} highlights={highlights} chronicle={chronicle} selectedUnit={sector.units.find((u) => u.unitId === selectedUnitId) ?? null} showHighlights={showHighlights} showRecap={modal === "recap"} showDeploy={modal === "deploy"} orbitalPingArmed={orbitalPingArmed} orbitalPingPreview={pingState.preview} shareCardUrl={shareCardUrl} onJump={jumpToHex} onCloseHighlights={() => setShowHighlights(false)} onCloseUnit={() => setSelectedUnitId(null)} onArmPing={() => setOrbitalPingArmed((v) => !v)} onDirective={(uid, txt) => setSector((prev) => sendDirectiveOptimistic(prev, uid, txt))} onShareUrl={setShareCardUrl} onCloseRecap={() => setModal("none")} onCloseDeploy={() => setModal("none")} />
    </div>
  );
}
