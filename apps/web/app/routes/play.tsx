import type { ReactElement } from "react";
import type { LinksFunction, MetaFunction } from "react-router";
import { App } from "../game/App.tsx";
import "../game/styles.css";
import { pageMeta } from "./page-meta.ts";

/** Asked for while the scripts are still loading. */
const PRELOADS = ["/cdn/world.json", "/earth/v1/globe-land.webp", "/earth/v1/globe-height.webp", "/earth/v1/globe-dry.webp"];

export const meta: MetaFunction = () => pageMeta("/play");
export const links: LinksFunction = () => PRELOADS.map((href) => ({ rel: "preload", href, as: "fetch", crossOrigin: "anonymous" }));

/** The game needs `window` and WebGL, so the prerendered page is only the shell. */
export function clientLoader(): null {
  return null;
}
clientLoader.hydrate = true as const;

export function HydrateFallback(): null {
  return null;
}

export default function Play(): ReactElement {
  return <App />;
}
