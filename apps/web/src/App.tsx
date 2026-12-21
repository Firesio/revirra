import { useEffect, useState, type ReactElement } from "react";
import { DioramaCanvas } from "./components/DioramaCanvas.js";
import { HighlightsDrawer } from "./components/HighlightsDrawer.js";
import { LiveTicker } from "./components/LiveTicker.js";
import { DeployModal, RecapModal, SharePreviewModal } from "./components/Modals.js";
import { TopBar } from "./components/TopBar.js";
import { UnitInspector } from "./components/UnitInspector.js";
import { SpectatorDiffStream, applySubtickDiff, fetchSectorSnapshots } from "./data-client.js";
import { createDemoBootstrap, createDemoChronicle, createDemoHighlights } from "./demo-sector.js";
import { axialToWorld, cameraForHex, type CameraState } from "./renderer-geometry.js";
import { exportShareCardPng } from "./share-card-export.js";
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

function useAutoDirector(
  enabled: boolean,
  items: readonly HighlightItem[],
  sector: SectorBootstrap,
  onFocus: (h3: string, unitId?: string) => void,
): void {
  useEffect(() => {
    if (!enabled || items.length === 0) return;
    let idx = 0;
    const id = window.setInterval(() => {
      const target = items[idx % items.length];
      idx += 1;
      if (target !== undefined) onFocus(target.h3Index, target.unitId);
    }, 6000);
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
        <UnitInspector unit={props.selectedUnit} orbitalPingArmed={props.orbitalPingArmed} onClose={props.onCloseUnit} onArmOrbitalPing={props.onArmPing} onSendDirective={props.onDirective} onExportEntryCard={(u, e) => props.onShareUrl(exportEntryCard(u, e))} />
      ) : null}
      {props.showRecap ? (
        <RecapModal recap={props.sector.recap} onJumpToHex={(h3) => { props.onJump(h3); props.onCloseRecap(); }} onClose={props.onCloseRecap} />
      ) : null}
      {props.showDeploy ? <DeployModal onClose={props.onCloseDeploy} /> : null}
      {props.shareCardUrl !== null ? <SharePreviewModal dataUrl={props.shareCardUrl} onClose={() => props.onShareUrl(null)} /> : null}
    </>
  );
}

export function App(): ReactElement {
  const { sector, setSector, highlights, chronicle, usedDemoFallback, streamStatus } = useSectorLiveData();
  const [camera, setCamera] = useState<CameraState>(initialCamera);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>("unit-01");
  const [showHighlights, setShowHighlights] = useState(true);
  const [autoDirector, setAutoDirector] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [showDeploy, setShowDeploy] = useState(false);
  const [orbitalPingArmed, setOrbitalPingArmed] = useState(false);
  const [orbitalPingH3, setOrbitalPingH3] = useState<string | null>(null);
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null);

  const jumpToHex = (h3: string, uid?: string): void => {
    setCamera((cam) => cameraForHex(sector, h3, cam.zoom) ?? cam);
    if (uid !== undefined) setSelectedUnitId(uid);
  };
  useAutoDirector(autoDirector, highlights.items, sector, jumpToHex);

  const handlePingHex = (cell: MapHexCell): void => {
    setOrbitalPingH3(cell.h3Index);
    setOrbitalPingArmed(false);
    setSector((prev) => ({
      ...prev,
      ticker: [{ id: `ping-${String(Date.now())}`, epochLabel: "PING", text: `Orbital Ping dispatched to h3:${cell.h3Index}`, h3Index: cell.h3Index, severity: "info" }, ...prev.ticker],
    }));
  };

  return (
    <div className="app-shell">
      <DioramaCanvas state={sector} camera={camera} selectedUnitId={selectedUnitId} reducedMotion={reducedMotion} orbitalPingArmed={orbitalPingArmed} orbitalPingH3={orbitalPingH3} onCameraChange={setCamera} onSelectUnit={(u) => setSelectedUnitId(u?.unitId ?? null)} onPickHexForPing={handlePingHex} />
      <TopBar sectorTitle={sector.sectorTitle} epochIso={sector.epochIso} weather={sector.weather} dayPhase={sector.dayPhase} activeUnits={sector.units.length} revivedGreenHexes={sector.revivedGreenHexes} streamStatus={streamStatus} usedDemoFallback={usedDemoFallback} autoDirector={autoDirector} showHighlights={showHighlights} reducedMotion={reducedMotion} onToggleHighlights={() => setShowHighlights((v) => !v)} onToggleAutoDirector={() => setAutoDirector((v) => !v)} onToggleReducedMotion={() => setReducedMotion((v) => !v)} onOpenRecap={() => setShowRecap(true)} onOpenDeploy={() => setShowDeploy(true)} />
      <AppOverlays sector={sector} highlights={highlights} chronicle={chronicle} selectedUnit={sector.units.find((u) => u.unitId === selectedUnitId) ?? null} showHighlights={showHighlights} showRecap={showRecap} showDeploy={showDeploy} orbitalPingArmed={orbitalPingArmed} shareCardUrl={shareCardUrl} onJump={jumpToHex} onCloseHighlights={() => setShowHighlights(false)} onCloseUnit={() => setSelectedUnitId(null)} onArmPing={() => setOrbitalPingArmed((v) => !v)} onDirective={(uid, txt) => setSector((prev) => sendDirectiveOptimistic(prev, uid, txt))} onShareUrl={setShareCardUrl} onCloseRecap={() => setShowRecap(false)} onCloseDeploy={() => setShowDeploy(false)} />
    </div>
  );
}
