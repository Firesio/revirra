/** Camera state, flights and the hooks that move the camera without the viewer's hand on it. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFlyToCamera, createFlyToTarget, pickAutoDirectorTarget, stepCameraFly, type CameraFlyTarget } from "../camera.js";
import { axialToWorld, cameraForCharted, type CameraState } from "../renderer-geometry.js";
import type { HighlightItem, SectorBootstrap, ViewTier } from "../types.js";
import { fitViewFor, screenForm, viewSplit } from "../view-scale.js";

function currentSplit(sector: SectorBootstrap): number {
  return viewSplit(sector.cells, window.innerWidth, window.innerHeight);
}

export function cameraForTier(tier: ViewTier, sector: SectorBootstrap): CameraState {
  const view = fitViewFor(tier === "tactical" ? "tactical" : "regional", currentSplit(sector), window.innerWidth, window.innerHeight);
  const framed = cameraForCharted(sector.units, sector.cells, view);
  return tier === "earth" ? { ...framed, zoom: 0.11 } : framed;
}

function useViewSplit(sector: SectorBootstrap): number {
  const { innerWidth, innerHeight } = window;
  return useMemo(() => viewSplit(sector.cells, innerWidth, innerHeight), [sector.cells, innerWidth, innerHeight]);
}

export function useMapCamera(sector: SectorBootstrap, reducedMotion: boolean) {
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
    // The panel covers the lower half of a narrow screen and the right half of a short one: park the target beside it.
    const form = screenForm(window.innerWidth, window.innerHeight);
    const lift = form === "narrow" ? window.innerHeight * 0.2 : 0;
    const shift = form === "short" ? window.innerWidth * 0.2 : 0;
    const res = createFlyToTarget(camRef.current, sector, h3, performance.now(), reducedMotion, Math.max(minZoom, currentSplit(sector) * 1.15), lift, shift);
    startFly(res.fly, res.camera);
  }, [sector, reducedMotion, startFly]);
  const flyToTier = useCallback((tier: ViewTier) => {
    const res = createFlyToCamera(camRef.current, cameraForTier(tier, sector), performance.now(), reducedMotion, 640);
    startFly(res.fly, res.camera);
  }, [sector, reducedMotion, startFly]);
  useEffect(() => stopFly, [stopFly]);
  return { camera, split: useViewSplit(sector), camRef, setCameraDirect, flyToHex, flyToTier };
}

export type MapCamera = ReturnType<typeof useMapCamera>;

export function useOpeningView(ready: boolean, sector: SectorBootstrap, setCameraDirect: (c: CameraState) => void): void {
  const doneRef = useRef(false);
  useEffect(() => {
    if (!ready || doneRef.current || sector.cells.length === 0) return;
    doneRef.current = true;
    setCameraDirect(cameraForTier("tactical", sector));
  }, [ready, sector, setCameraDirect]);
}

export function useAutoDirector(enabled: boolean, items: readonly HighlightItem[], sector: SectorBootstrap, onFocus: (h3: string, uid?: string) => void): void {
  const latest = useRef({ items, sector, onFocus });
  latest.current = { items, sector, onFocus };
  useEffect(() => {
    if (!enabled) return undefined;
    let visited: readonly string[] = [];
    const step = (): void => {
      const target = pickAutoDirectorTarget(latest.current.sector, latest.current.items, visited);
      if (!target) return;
      visited = [...visited.slice(-4), target.h3Index];
      latest.current.onFocus(target.h3Index, target.unitId);
    };
    step();
    const id = window.setInterval(step, 5500);
    return () => window.clearInterval(id);
  }, [enabled]);
}
