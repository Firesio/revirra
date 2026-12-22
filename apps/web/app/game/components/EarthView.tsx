import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import type { InputMode } from "../input.js";
import type { MapScene } from "../scene.js";
import { MapEngine, type MapEvents } from "./map-engine.js";

export interface EarthViewProps extends MapEvents {
  readonly scene: MapScene;
  readonly inputMode: InputMode;
  /** Lets the rest of the page move the camera. */
  readonly engineRef: RefObject<MapEngine | null>;
}

export function EarthView(props: EarthViewProps): ReactElement {
  const groundRef = useRef<HTMLCanvasElement | null>(null);
  const topRef = useRef<HTMLCanvasElement | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [isSupported, setSupported] = useState(true);
  const { engineRef, scene, inputMode } = props;
  useEffect(() => {
    if (!groundRef.current || !topRef.current) return undefined;
    try {
      const engine = new MapEngine(groundRef.current, topRef.current, latest.current.scene, {
        onPick: (hit, at) => { latest.current.onPick(hit, at); },
        onCamera: (camera) => { latest.current.onCamera(camera); },
        onTouched: () => { latest.current.onTouched(); },
      });
      engineRef.current = engine;
      return () => { engineRef.current = null; engine.destroy(); };
    } catch (error) {
      console.error(error);
      setSupported(false);
      return undefined;
    }
  }, [engineRef]);
  useEffect(() => { engineRef.current?.setScene(scene, inputMode); }, [engineRef, scene, inputMode]);
  return (
    <div className="absolute inset-0 size-full">
      <canvas ref={groundRef} className="absolute inset-0 block size-full" />
      <canvas ref={topRef} className="absolute inset-0 block size-full cursor-grab touch-none active:cursor-grabbing" role="img" aria-label="Map of the Earth with the robots on it" />
      {isSupported ? null : <p className="absolute inset-0 grid place-items-center p-6 text-center">This browser cannot draw the Earth. Turn on hardware acceleration, or open Revirra in another browser.</p>}
    </div>
  );
}
