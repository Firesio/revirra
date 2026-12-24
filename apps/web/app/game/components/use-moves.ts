/** Moves the camera to robots, places and back out, and follows the address when it changes. */

import { useEffect, useRef, type RefObject } from "react";
import { playSfx } from "../audio-fx.js";
import type { Sight } from "../camera.js";
import { cameraFor } from "../director.js";
import type { UnitView } from "../types.js";
import { cellKey } from "../url-state.js";
import type { MapEngine } from "./map-engine.js";
import type { Ui } from "./use-ui.js";

/** Keeps the subject clear of the panel: left of it on a wide screen, above it on a phone. */
function parkFor(): { readonly x: number; readonly y: number } {
  const isWide = window.innerWidth > 900 || window.innerHeight <= 500;
  return isWide ? { x: -190, y: 0 } : { x: 0, y: -window.innerHeight * 0.24 };
}

export interface Moves {
  readonly showPoint: (at: Sight) => void;
  readonly showUnit: (unitId: string) => void;
  /** Opens the ground without moving: the viewer just pressed on it. */
  readonly openGround: (at: Sight) => void;
  /** Opens a building without moving, for the same reason. */
  readonly openStructure: (structureId: string, at: Sight) => void;
  /** Opens a building somewhere else and flies there. */
  readonly showStructure: (structureId: string, at: Sight) => void;
  /** Goes nearer to a place and opens nothing. */
  readonly approach: (at: Sight, distKm: number) => void;
  readonly zoomOut: (distKm: number) => void;
}

type Sent = { readonly key: string; readonly map: MapEngine | null };

/** A shared link, back or forward change what is open without a press on the page: fly there. */
function useFollowAddress(ui: Ui, units: readonly UnitView[], engine: RefObject<MapEngine | null>) {
  const { selection } = ui;
  const unit = selection.kind === "unit" ? units.find((u) => u.unitId === selection.unitId) : undefined;
  const place = selection.kind === "ground" || selection.kind === "structure" ? selection.at : undefined;
  const at = place ?? (unit && cameraFor(unit));
  // A building and the ground it stands on are the same place: going from one to the other moves nothing.
  const key = selection.kind === "unit" ? selection.unitId : place ? cellKey(place) : "";
  /** What the camera was last sent to, and on which map: a map that was built again has to be told again. */
  const sentTo = useRef<Sent>({ key: "", map: null });
  const isThere = at !== undefined;
  useEffect(() => {
    const map = engine.current;
    if (!key) { sentTo.current = { key, map }; return; }
    if (!at || !map || (key === sentTo.current.key && map === sentTo.current.map)) return;
    sentTo.current = { key, map };
    map.flyTo(at, parkFor());
  }, [key, isThere, engine]);
  return (sent: string): void => { sentTo.current = { key: sent, map: engine.current }; };
}

export function useMoves(ui: Ui, units: readonly UnitView[], engine: RefObject<MapEngine | null>): Moves {
  const markSent = useFollowAddress(ui, units, engine);
  const showPoint = (at: Sight): void => {
    markSent(cellKey(at));
    ui.selectGround(at);
    engine.current?.flyTo(at, parkFor());
  };
  const showUnit = (unitId: string): void => {
    const unit = units.find((u) => u.unitId === unitId);
    if (!unit) return;
    playSfx("select", ui.settings.sfxEnabled);
    markSent(unitId);
    ui.selectUnit(unitId);
    engine.current?.flyTo(cameraFor(unit), parkFor());
  };
  const openGround = (at: Sight): void => { markSent(cellKey(at)); ui.selectGround(at); };
  const openStructure = (structureId: string, at: Sight): void => { markSent(cellKey(at)); ui.selectStructure(structureId, at); };
  const showStructure = (structureId: string, at: Sight): void => { openStructure(structureId, at); engine.current?.flyTo(at, parkFor()); };
  const approach = (at: Sight, distKm: number): void => { engine.current?.flyTo({ ...at, distKm }); };
  const zoomOut = (distKm: number): void => { const now = engine.current?.rig.camera; if (now) engine.current?.flyTo({ ...now, distKm }); };
  return { showPoint, showUnit, openGround, openStructure, showStructure, approach, zoomOut };
}
