import { useEffect, useRef, type PointerEvent, type ReactElement } from "react";
import { panCameraByScreenDelta, resolveViewTier, zoomCameraByWheel } from "../camera.js";
import { wrapCanvas2D } from "../canvas-port.js";
import { type HoverTarget, pickHoverTarget } from "../hover-pick.js";
import { pickPlanetSectorAtScreen } from "../renderer-earth.js";
import { type CameraState, cullVisibleHexes, pickHexAtScreen } from "../renderer-geometry.js";
import { renderDioramaFrame } from "../renderer-scene.js";
import type { MapHexCell, PlanetOverview, PlanetSeedhead, SectorBootstrap, UnitView } from "../types.js";

export interface DioramaCanvasProps {
  readonly state: SectorBootstrap; readonly planetOverview: PlanetOverview; readonly camera: CameraState;
  readonly selectedUnitId: string | null; readonly selectedHexH3: string | null; readonly showBubbles: boolean;
  readonly reducedMotion: boolean; readonly orbitalPingArmed: boolean; readonly orbitalPingH3: string | null;
  readonly onCameraChange: (next: CameraState) => void; readonly onSelectUnit: (unit: UnitView | null) => void;
  readonly onSelectHex: (cell: MapHexCell | null) => void;
  readonly onSelectStructure?: (cell: MapHexCell, structureId: string) => void;
  readonly onSelectPoi?: (cell: MapHexCell) => void;
  readonly onPickHexForPing: (cell: MapHexCell) => void;
  readonly onClickPlanetSector: (sector: PlanetSeedhead) => void; readonly onZoomToCell: (cell: MapHexCell) => void;
}

function paintCanvas(canvas: HTMLCanvasElement, props: DioramaCanvasProps, hover: HoverTarget | null, timeMs: number): void {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  const w = canvas.clientWidth; const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderDioramaFrame(wrapCanvas2D(ctx), props.state, props.camera, w, h, {
    selectedUnitId: props.selectedUnitId, selectedHexH3: props.selectedHexH3,
    hoveredHexH3: hover?.kind === "hex" ? hover.h3Index : null,
    hoveredSectorId: hover?.kind === "sector" ? hover.sectorId : null,
    hoverTarget: hover, planetOverview: props.planetOverview, showBubbles: props.showBubbles,
    reducedMotion: props.reducedMotion, timeMs, orbitalPingH3: props.orbitalPingH3,
  });
}

function handleTap(canvas: HTMLCanvasElement, props: DioramaCanvasProps, clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left; const sy = clientY - rect.top;
  const tier = resolveViewTier(props.camera.zoom);
  if (tier === "earth") {
    const sector = pickPlanetSectorAtScreen(props.planetOverview, rect.width, rect.height, sx, sy);
    if (sector) props.onClickPlanetSector(sector);
    return;
  }
  const visible = cullVisibleHexes(props.state.cells, props.camera, rect.width, rect.height, tier === "regional" ? 2000 : 240);
  const cell = pickHexAtScreen(visible, props.camera, sx, sy);
  if (props.orbitalPingArmed && cell) { props.onPickHexForPing(cell); return; }
  const hit = pickHoverTarget(props.state, visible, props.camera, rect.width, rect.height, sx, sy);
  if (hit?.kind === "unit") {
    const unit = props.state.units.find((u) => u.unitId === hit.unitId) ?? null;
    if (unit) { props.onSelectUnit(unit); return; }
  }
  if (hit?.kind === "structure" && props.onSelectStructure) {
    const targetCell = props.state.cells.find((c) => c.h3Index === hit.h3Index);
    if (targetCell) { props.onSelectStructure(targetCell, hit.structureId); return; }
  }
  if (hit?.kind === "poi" && props.onSelectPoi) {
    const targetCell = props.state.cells.find((c) => c.h3Index === hit.h3Index);
    if (targetCell) { props.onSelectPoi(targetCell); return; }
  }
  if (tier === "regional" && cell) props.onZoomToCell(cell);
  else props.onSelectHex(cell);
}

function updateHoverState(canvas: HTMLCanvasElement, p: DioramaCanvasProps, clientX: number, clientY: number): HoverTarget | null {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left; const sy = clientY - rect.top;
  if (resolveViewTier(p.camera.zoom) === "earth") {
    const sector = pickPlanetSectorAtScreen(p.planetOverview, rect.width, rect.height, sx, sy);
    return sector ? { kind: "sector", sectorId: sector.id } : null;
  }
  const visible = cullVisibleHexes(p.state.cells, p.camera, rect.width, rect.height, 240);
  return pickHoverTarget(p.state, visible, p.camera, rect.width, rect.height, sx, sy);
}

function handlePinch(canvas: HTMLCanvasElement, p: DioramaCanvasProps, pointers: Map<number, { x: number; y: number }>, pinchRef: React.MutableRefObject<number | null>): void {
  const pts = Array.from(pointers.values());
  const a = pts[0]; const b = pts[1];
  if (!a || !b) return;
  const dist = Math.hypot(a.x - b.x, a.y - b.y);
  if (pinchRef.current !== null && Math.abs(dist - pinchRef.current) > 2) {
    const rect = canvas.getBoundingClientRect();
    p.onCameraChange(zoomCameraByWheel(p.camera, dist > pinchRef.current ? -100 : 100, { sx: (a.x + b.x) / 2 - rect.left, sy: (a.y + b.y) / 2 - rect.top, width: rect.width, height: rect.height }));
  }
  pinchRef.current = dist;
}

function useWheelAndGestureZoom(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  propsRef: React.MutableRefObject<DioramaCanvasProps>,
  lastActiveRef: React.MutableRefObject<number>,
): void {
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const onWheelNative = (e: WheelEvent): void => {
      e.preventDefault();
      lastActiveRef.current = performance.now();
      const r = el.getBoundingClientRect();
      propsRef.current.onCameraChange(
        zoomCameraByWheel(
          propsRef.current.camera,
          e.deltaY,
          { sx: e.clientX - r.left, sy: e.clientY - r.top, width: r.width, height: r.height },
          { isPinch: e.ctrlKey || e.metaKey, deltaMode: e.deltaMode },
        ),
      );
    };
    const blockGesture = (e: Event): void => { e.preventDefault(); };
    el.addEventListener("wheel", onWheelNative, { passive: false });
    el.addEventListener("gesturestart", blockGesture, { passive: false });
    el.addEventListener("gesturechange", blockGesture, { passive: false });
    el.addEventListener("gestureend", blockGesture, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheelNative);
      el.removeEventListener("gesturestart", blockGesture);
      el.removeEventListener("gesturechange", blockGesture);
      el.removeEventListener("gestureend", blockGesture);
    };
  }, [canvasRef, propsRef, lastActiveRef]);
}

function applyHoverCursor(el: HTMLCanvasElement, props: DioramaCanvasProps, x: number, y: number): HoverTarget | null {
  const next = updateHoverState(el, props, x, y);
  const interactive = next !== null && next.kind !== "hex";
  el.style.cursor = interactive ? "pointer" : "grab";
  return next;
}

export function DioramaCanvas(props: DioramaCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props); propsRef.current = props;
  const hoverRef = useRef<HoverTarget | null>(null);
  const dragRef = useRef({ active: false, x: 0, y: 0, moved: false });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<number | null>(null);
  const lastActiveRef = useRef<number>(0);
  useEffect(() => {
    let rafId = 0; let lastDraw = 0;
    const draw = (t: number): void => {
      if (t - lastActiveRef.current <= 450 || t - lastDraw >= 36) {
        lastDraw = t;
        if (canvasRef.current) paintCanvas(canvasRef.current, propsRef.current, hoverRef.current, t);
      }
      rafId = window.requestAnimationFrame(draw);
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  useWheelAndGestureZoom(canvasRef, propsRef, lastActiveRef);
  const onDown = (e: PointerEvent<HTMLCanvasElement>): void => { lastActiveRef.current = performance.now(); pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent<HTMLCanvasElement>): void => {
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && canvasRef.current) { lastActiveRef.current = performance.now(); handlePinch(canvasRef.current, propsRef.current, pointersRef.current, pinchRef); return; }
    if (!dragRef.current.active) { if (canvasRef.current) { hoverRef.current = applyHoverCursor(canvasRef.current, propsRef.current, e.clientX, e.clientY); lastActiveRef.current = performance.now(); } return; }
    lastActiveRef.current = performance.now();
    const dx = e.clientX - dragRef.current.x; const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    dragRef.current.x = e.clientX; dragRef.current.y = e.clientY;
    propsRef.current.onCameraChange(panCameraByScreenDelta(propsRef.current.camera, dx, dy));
  };
  const onUp = (e: PointerEvent<HTMLCanvasElement>): void => { pointersRef.current.delete(e.pointerId); if (pointersRef.current.size < 2) pinchRef.current = null; const moved = dragRef.current.moved; dragRef.current.active = false; if (!moved && canvasRef.current) handleTap(canvasRef.current, propsRef.current, e.clientX, e.clientY); };
  return <canvas ref={canvasRef} className="diorama-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />;
}
