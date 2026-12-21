import { useEffect, useRef, type PointerEvent, type ReactElement, type WheelEvent } from "react";
import { wrapCanvas2D } from "../canvas-port.js";
import {
  type CameraState,
  cullVisibleHexes,
  pickHexAtScreen,
  pickUnitAtScreen,
} from "../renderer-geometry.js";
import { renderDioramaFrame } from "../renderer-scene.js";
import type { MapHexCell, SectorBootstrap, UnitView } from "../types.js";

export interface DioramaCanvasProps {
  readonly state: SectorBootstrap;
  readonly camera: CameraState;
  readonly selectedUnitId: string | null;
  readonly reducedMotion: boolean;
  readonly orbitalPingArmed: boolean;
  readonly orbitalPingH3: string | null;
  readonly onCameraChange: (next: CameraState) => void;
  readonly onSelectUnit: (unit: UnitView | null) => void;
  readonly onPickHexForPing: (cell: MapHexCell) => void;
}

function paintCanvas(canvas: HTMLCanvasElement, props: DioramaCanvasProps, timeMs: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (ctx === null) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderDioramaFrame(wrapCanvas2D(ctx), props.state, props.camera, w, h, {
    selectedUnitId: props.selectedUnitId,
    showBubbles: true,
    reducedMotion: props.reducedMotion,
    timeMs,
    orbitalPingH3: props.orbitalPingH3,
  });
}

function handleCanvasTap(canvas: HTMLCanvasElement, props: DioramaCanvasProps, clientX: number, clientY: number): void {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  if (props.orbitalPingArmed) {
    const visible = cullVisibleHexes(props.state.cells, props.camera, rect.width, rect.height, 150);
    const cell = pickHexAtScreen(visible, props.camera, sx, sy);
    if (cell !== null) props.onPickHexForPing(cell);
    return;
  }
  props.onSelectUnit(pickUnitAtScreen(props.state.units, props.camera, rect.width, rect.height, sx, sy));
}

export function DioramaCanvas(props: DioramaCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef({ active: false, x: 0, y: 0, moved: false });

  useEffect(() => {
    let rafId = 0;
    const draw = (timeMs: number): void => {
      if (canvasRef.current !== null) paintCanvas(canvasRef.current, props, timeMs);
      if (!props.reducedMotion) rafId = window.requestAnimationFrame(draw);
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [props]);

  const onDown = (e: PointerEvent<HTMLCanvasElement>): void => {
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>): void => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    props.onCameraChange({ x: props.camera.x - dx / props.camera.zoom, y: props.camera.y - dy / props.camera.zoom, zoom: props.camera.zoom });
  };
  const onUp = (e: PointerEvent<HTMLCanvasElement>): void => {
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!moved && canvasRef.current !== null) handleCanvasTap(canvasRef.current, props, e.clientX, e.clientY);
  };
  const onWheel = (e: WheelEvent<HTMLCanvasElement>): void => {
    const nextZoom = Math.max(0.55, Math.min(2.1, props.camera.zoom * (e.deltaY < 0 ? 1.09 : 0.92)));
    props.onCameraChange({ ...props.camera, zoom: nextZoom });
  };

  return <canvas ref={canvasRef} className="diorama-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={onWheel} />;
}
