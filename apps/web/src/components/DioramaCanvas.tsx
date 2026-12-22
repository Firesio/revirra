import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactElement } from "react";
import {
  clampCameraToBounds,
  classifyWheelIntent,
  computeSectorBounds,
  type InputMode,
  isDragDisplacement,
  panCameraByScreenDelta,
  type PanVelocity,
  resolveViewTier,
  stepPanInertia,
  stepZoomDamp,
  type ZoomDampTarget,
  zoomCameraByRatio,
} from "../camera.js";
import { wrapCanvas2D } from "../canvas-port.js";
import { type HoverTarget, pickHoverTarget, pickRegionalTarget } from "../hover-pick.js";
import { pickPlanetSectorAtScreen } from "../renderer-earth.js";
import { type CameraState, cullVisibleHexes, pickHexAtScreen } from "../renderer-geometry.js";
import { renderDioramaFrame } from "../renderer-scene.js";
import type { MapHexCell, PlanetOverview, PlanetSeedhead, SectorBootstrap, UnitView } from "../types.js";

export interface DioramaCanvasProps {
  readonly state: SectorBootstrap; readonly planetOverview: PlanetOverview; readonly camera: CameraState;
  readonly selectedUnitId: string | null; readonly selectedHexH3: string | null; readonly showBubbles: boolean;
  readonly showTerritory: boolean; readonly inputMode: InputMode; readonly textScale: number; readonly split: number;
  readonly reducedMotion: boolean; readonly orbitalPingArmed: boolean; readonly orbitalPingH3: string | null;
  readonly onCameraChange: (next: CameraState) => void; readonly onSelectUnit: (unit: UnitView | null) => void;
  readonly onSelectHex: (cell: MapHexCell | null) => void;
  readonly onSelectStructure: (cell: MapHexCell, structureId: string) => void;
  readonly onSelectPoi: (cell: MapHexCell) => void;
  readonly onPickHexForPing: (cell: MapHexCell) => void;
  readonly onClickPlanetSector: (sector: PlanetSeedhead) => void; readonly onZoomToCell: (cell: MapHexCell, minZoom?: number) => void;
}

interface DragState {
  active: boolean; startX: number; startY: number; x: number; y: number;
  moved: boolean; lastMs: number; vx: number; vy: number;
}

function readGestureScale(e: Event): number | null {
  if (!("scale" in e)) return null;
  const val: unknown = e.scale;
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? val : null;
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
    hoverTarget: hover, planetOverview: props.planetOverview, showBubbles: props.showBubbles,
    showTerritory: props.showTerritory, textScale: props.textScale, split: props.split,
    reducedMotion: props.reducedMotion, timeMs, orbitalPingH3: props.orbitalPingH3,
  });
}

function handleTap(canvas: HTMLCanvasElement, props: DioramaCanvasProps, clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left; const sy = clientY - rect.top;
  const tier = resolveViewTier(props.camera.zoom, props.split);
  if (tier === "earth") {
    const sector = pickPlanetSectorAtScreen(props.planetOverview, rect.width, rect.height, sx, sy);
    if (sector) props.onClickPlanetSector(sector);
    return;
  }
  const visible = cullVisibleHexes(props.state.cells, props.camera, rect.width, rect.height, tier === "regional" ? 2000 : 900);
  const cell = pickHexAtScreen(visible, props.camera, sx, sy);
  if (props.orbitalPingArmed && cell) { props.onPickHexForPing(cell); return; }
  const hit = (tier === "regional" ? pickRegionalTarget : pickHoverTarget)(props.state, visible, props.camera, rect.width, rect.height, sx, sy);
  if (hit?.kind === "unit") {
    const unit = props.state.units.find((u) => u.unitId === hit.unitId) ?? null;
    if (unit) { props.onSelectUnit(unit); return; }
  }
  if (hit?.kind === "structure") {
    const targetCell = props.state.cells.find((c) => c.h3Index === hit.h3Index);
    if (targetCell) { props.onSelectStructure(targetCell, hit.structureId); return; }
  }
  if (hit?.kind === "poi") {
    const targetCell = props.state.cells.find((c) => c.h3Index === hit.h3Index);
    if (targetCell) { props.onSelectPoi(targetCell); return; }
  }
  if (tier === "regional" && cell) props.onZoomToCell(cell);
  else props.onSelectHex(cell);
}

function handleDoubleClickAt(canvas: HTMLCanvasElement, props: DioramaCanvasProps, clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left; const sy = clientY - rect.top;
  const tier = resolveViewTier(props.camera.zoom, props.split);
  if (tier === "earth") return;
  const visible = cullVisibleHexes(props.state.cells, props.camera, rect.width, rect.height, 900);
  const hit = (tier === "regional" ? pickRegionalTarget : pickHoverTarget)(props.state, visible, props.camera, rect.width, rect.height, sx, sy);
  if (hit?.kind === "unit") {
    const unit = props.state.units.find((u) => u.unitId === hit.unitId);
    if (unit) { props.onSelectUnit(unit); return; }
  }
  const cell = pickHexAtScreen(visible, props.camera, sx, sy);
  if (cell) props.onZoomToCell(cell, 1.28);
}

function updateHoverState(canvas: HTMLCanvasElement, p: DioramaCanvasProps, clientX: number, clientY: number): HoverTarget | null {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left; const sy = clientY - rect.top;
  const tier = resolveViewTier(p.camera.zoom, p.split);
  if (tier === "earth") {
    const sector = pickPlanetSectorAtScreen(p.planetOverview, rect.width, rect.height, sx, sy);
    return sector ? { kind: "sector", sectorId: sector.id } : null;
  }
  const visible = cullVisibleHexes(p.state.cells, p.camera, rect.width, rect.height, 900);
  return (tier === "regional" ? pickRegionalTarget : pickHoverTarget)(p.state, visible, p.camera, rect.width, rect.height, sx, sy);
}

function handlePinch(canvas: HTMLCanvasElement, p: DioramaCanvasProps, pointers: Map<number, { x: number; y: number }>, pinchRef: React.MutableRefObject<number | null>): void {
  const pts = Array.from(pointers.values());
  const a = pts[0]; const b = pts[1];
  if (!a || !b) return;
  const dist = Math.hypot(a.x - b.x, a.y - b.y);
  if (pinchRef.current !== null && pinchRef.current > 0 && Math.abs(dist - pinchRef.current) > 1.5) {
    const rect = canvas.getBoundingClientRect();
    const bounds = computeSectorBounds(p.state.cells);
    const next = zoomCameraByRatio(p.camera, dist / pinchRef.current, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top, rect.width, rect.height);
    p.onCameraChange(clampCameraToBounds(next, bounds));
  }
  pinchRef.current = dist;
}

function onWheelEvent(
  e: WheelEvent,
  el: HTMLCanvasElement,
  propsRef: React.MutableRefObject<DioramaCanvasProps>,
  zoomTargetRef: React.MutableRefObject<ZoomDampTarget | null>,
  inertiaRef: React.MutableRefObject<PanVelocity | null>,
  lastActiveRef: React.MutableRefObject<number>,
): void {
  e.preventDefault();
  lastActiveRef.current = performance.now();
  inertiaRef.current = null;
  const p = propsRef.current;
  const r = el.getBoundingClientRect();
  const intent = classifyWheelIntent(
    { deltaX: e.deltaX, deltaY: e.deltaY, ctrlKey: e.ctrlKey, metaKey: e.metaKey, deltaMode: e.deltaMode },
    p.inputMode,
  );
  if (intent === "pan") {
    zoomTargetRef.current = null;
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
    const bounds = computeSectorBounds(p.state.cells);
    p.onCameraChange(clampCameraToBounds(panCameraByScreenDelta(p.camera, -e.deltaX * scale, -e.deltaY * scale), bounds));
    return;
  }
  const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
  const clamped = Math.max(-180, Math.min(180, e.deltaY * modeScale));
  const sens = e.ctrlKey || e.metaKey ? 0.01 : 0.002;
  const baseZoom = zoomTargetRef.current?.targetZoom ?? p.camera.zoom;
  zoomTargetRef.current = {
    targetZoom: Math.max(0.06, Math.min(2.4, baseZoom * Math.exp(-clamped * sens))),
    anchorSx: e.clientX - r.left, anchorSy: e.clientY - r.top, width: r.width, height: r.height,
  };
}

function useWheelAndGestureZoom(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  propsRef: React.MutableRefObject<DioramaCanvasProps>,
  zoomTargetRef: React.MutableRefObject<ZoomDampTarget | null>,
  inertiaRef: React.MutableRefObject<PanVelocity | null>,
  lastActiveRef: React.MutableRefObject<number>,
): void {
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    let gestureScale = 1;
    const onWheelNative = (e: WheelEvent): void => onWheelEvent(e, el, propsRef, zoomTargetRef, inertiaRef, lastActiveRef);
    const onGestureStart = (e: Event): void => { e.preventDefault(); gestureScale = readGestureScale(e) ?? 1; zoomTargetRef.current = null; };
    const onGestureChange = (e: Event): void => {
      e.preventDefault();
      const s = readGestureScale(e);
      if (s === null || gestureScale <= 0) return;
      const ratio = s / gestureScale; gestureScale = s;
      const r = el.getBoundingClientRect(); const p = propsRef.current;
      const next = zoomCameraByRatio(p.camera, ratio, r.width / 2, r.height / 2, r.width, r.height);
      p.onCameraChange(clampCameraToBounds(next, computeSectorBounds(p.state.cells)));
      lastActiveRef.current = performance.now();
    };
    const onGestureEnd = (e: Event): void => { e.preventDefault(); gestureScale = 1; };
    el.addEventListener("wheel", onWheelNative, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false });
    el.addEventListener("gesturechange", onGestureChange, { passive: false });
    el.addEventListener("gestureend", onGestureEnd, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheelNative);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
    };
  }, [canvasRef, propsRef, zoomTargetRef, inertiaRef, lastActiveRef]);
}

function stepMotion(
  propsRef: React.MutableRefObject<DioramaCanvasProps>,
  zoomTargetRef: React.MutableRefObject<ZoomDampTarget | null>,
  inertiaRef: React.MutableRefObject<PanVelocity | null>,
  dtMs: number,
  lastActiveRef: React.MutableRefObject<number>,
): void {
  const p = propsRef.current;
  const bounds = computeSectorBounds(p.state.cells);
  if (zoomTargetRef.current !== null) {
    const res = stepZoomDamp(p.camera, zoomTargetRef.current, dtMs, bounds);
    p.onCameraChange(res.camera);
    if (res.done) zoomTargetRef.current = null;
    lastActiveRef.current = performance.now();
  } else if (inertiaRef.current !== null) {
    const res = stepPanInertia(p.camera, inertiaRef.current, dtMs, bounds);
    p.onCameraChange(res.camera);
    inertiaRef.current = res.done ? null : res.velocity;
    lastActiveRef.current = performance.now();
  }
}

function applyHoverCursor(el: HTMLCanvasElement, props: DioramaCanvasProps, x: number, y: number): HoverTarget | null {
  const next = updateHoverState(el, props, x, y);
  const interactive = next !== null && next.kind !== "hex";
  el.style.cursor = interactive ? "pointer" : "grab";
  return next;
}

function applyDragStep(d: DragState, clientX: number, clientY: number, now: number, props: DioramaCanvasProps): void {
  const dx = clientX - d.x; const dy = clientY - d.y; const dt = Math.max(4, now - d.lastMs);
  if (isDragDisplacement(d.startX, d.startY, clientX, clientY)) d.moved = true;
  d.vx = d.vx * 0.4 + (dx / dt) * 0.6; d.vy = d.vy * 0.4 + (dy / dt) * 0.6;
  d.x = clientX; d.y = clientY; d.lastMs = now;
  const bounds = computeSectorBounds(props.state.cells);
  props.onCameraChange(clampCameraToBounds(panCameraByScreenDelta(props.camera, dx, dy), bounds));
}

function usePointerHandlers(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  propsRef: React.MutableRefObject<DioramaCanvasProps>,
  hoverRef: React.MutableRefObject<HoverTarget | null>,
  zoomTargetRef: React.MutableRefObject<ZoomDampTarget | null>,
  inertiaRef: React.MutableRefObject<PanVelocity | null>,
  lastActiveRef: React.MutableRefObject<number>,
) {
  const dragRef = useRef<DragState>({ active: false, startX: 0, startY: 0, x: 0, y: 0, moved: false, lastMs: 0, vx: 0, vy: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<number | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>): void => {
    const now = performance.now(); lastActiveRef.current = now; inertiaRef.current = null; zoomTargetRef.current = null;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, lastMs: now, vx: 0, vy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.style.cursor = "grabbing";
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>): void => {
    const now = performance.now();
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && canvasRef.current) { lastActiveRef.current = now; handlePinch(canvasRef.current, propsRef.current, pointersRef.current, pinchRef); return; }
    if (!dragRef.current.active) { if (canvasRef.current) { hoverRef.current = applyHoverCursor(canvasRef.current, propsRef.current, e.clientX, e.clientY); lastActiveRef.current = now; } return; }
    lastActiveRef.current = now;
    applyDragStep(dragRef.current, e.clientX, e.clientY, now, propsRef.current);
  };
  const onUp = (e: PointerEvent<HTMLCanvasElement>): void => {
    pointersRef.current.delete(e.pointerId); if (pointersRef.current.size < 2) pinchRef.current = null;
    const d = dragRef.current; d.active = false; e.currentTarget.style.cursor = "grab";
    if (!d.moved && canvasRef.current) handleTap(canvasRef.current, propsRef.current, e.clientX, e.clientY);
    else if (!propsRef.current.reducedMotion && Math.hypot(d.vx, d.vy) > 0.08 && performance.now() - d.lastMs < 110) inertiaRef.current = { vx: d.vx, vy: d.vy };
  };
  const onDoubleClick = (e: MouseEvent<HTMLCanvasElement>): void => { if (canvasRef.current) handleDoubleClickAt(canvasRef.current, propsRef.current, e.clientX, e.clientY); };
  return { onDown, onMove, onUp, onDoubleClick };
}

export function DioramaCanvas(props: DioramaCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props); propsRef.current = props;
  const hoverRef = useRef<HoverTarget | null>(null);
  const zoomTargetRef = useRef<ZoomDampTarget | null>(null);
  const inertiaRef = useRef<PanVelocity | null>(null);
  const lastActiveRef = useRef<number>(0);
  useEffect(() => {
    let rafId = 0; let lastDraw = 0; let lastFrame = performance.now();
    const draw = (t: number): void => {
      const dt = Math.max(0, Math.min(80, t - lastFrame)); lastFrame = t;
      stepMotion(propsRef, zoomTargetRef, inertiaRef, dt, lastActiveRef);
      if (t - lastActiveRef.current <= 450 || t - lastDraw >= 36) {
        lastDraw = t;
        if (canvasRef.current) paintCanvas(canvasRef.current, propsRef.current, hoverRef.current, t);
      }
      rafId = window.requestAnimationFrame(draw);
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  useWheelAndGestureZoom(canvasRef, propsRef, zoomTargetRef, inertiaRef, lastActiveRef);
  const ptr = usePointerHandlers(canvasRef, propsRef, hoverRef, zoomTargetRef, inertiaRef, lastActiveRef);
  return <canvas ref={canvasRef} className="diorama-canvas" onPointerDown={ptr.onDown} onPointerMove={ptr.onMove} onPointerUp={ptr.onUp} onPointerCancel={ptr.onUp} onDoubleClick={ptr.onDoubleClick} />;
}
