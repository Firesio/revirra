/** The first screen: a film of the camp at dusk behind the name of the thing and the way in. */

import type { ReactElement } from "react";
import tallStill from "./images/camp-tall-900.avif";
import tallMp4 from "./images/camp-tall.mp4";
import tallWebm from "./images/camp-tall.webm";
import wideFallback from "./images/camp-1280.webp";
import wideMp4 from "./images/camp-1080.mp4";
import wideWebm from "./images/camp-1080.webm";
import wideLarge from "./images/camp-1920.avif";
import wideSmall from "./images/camp-1280.avif";
import { PRIMARY, SECONDARY } from "./Shell.tsx";

const TALL = "(max-aspect-ratio: 4/5)";
const WIDE = "(min-aspect-ratio: 4/5)";
/** No source fits when a visitor asks for less motion, so nothing is loaded and the still stays. */
const MOVING = "(prefers-reduced-motion: no-preference)";
const COVER = "absolute inset-0 h-full w-full max-w-none object-cover";

function Backdrop(): ReactElement {
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden">
      <picture>
        <source media={TALL} type="image/avif" srcSet={tallStill} />
        <source type="image/avif" srcSet={`${wideSmall} 1280w, ${wideLarge} 1920w`} sizes="100vw" />
        <img src={wideFallback} alt="A blue, a yellow and a red robot on dead red ground, around a glass dome full of green plants and a solar tower. Behind them a drowned, ruined city at dusk." width={1280} height={720} fetchPriority="high" className={`${COVER} object-[68%_100%] lg:object-[20%_100%]`} />
      </picture>
      <video autoPlay muted loop playsInline aria-hidden="true" tabIndex={-1} className={`${COVER} object-[68%_100%] lg:object-[20%_100%]`}>
        <source media={`${WIDE} and ${MOVING}`} src={wideWebm} type="video/webm" />
        <source media={`${WIDE} and ${MOVING}`} src={wideMp4} type="video/mp4" />
        <source media={`${TALL} and ${MOVING}`} src={tallWebm} type="video/webm" />
        <source media={`${TALL} and ${MOVING}`} src={tallMp4} type="video/mp4" />
      </video>
      <div className="absolute inset-x-0 bottom-0 h-1/4 lg:h-[45%] bg-linear-to-t from-ink via-[#07090d88] to-transparent" />
    </div>
  );
}

export function TitleScreen(): ReactElement {
  return (
    <section aria-labelledby="title" className="relative isolate flex min-h-[max(38rem,100svh)] flex-col px-5 pb-8 pt-24 sm:px-8 lg:pb-16 lg:pt-28">
      <Backdrop />
      <div className="max-w-[44rem]">
        <p className="font-display text-lg font-bold text-gold">Earth, 2427</p>
        <h1 id="title" className="mt-2 font-display text-[2.6rem] font-bold leading-[1.02] sm:text-6xl xl:text-7xl">A dead Earth. Robots with minds of their own.</h1>
      </div>
      <p className="mt-4 max-w-[34rem] text-lg text-fg sm:text-xl lg:mt-auto lg:max-w-[25rem] lg:leading-snug 2xl:max-w-[30rem] 2xl:text-2xl 2xl:leading-snug">Each one is driven by a real AI agent. Nobody tells them to be friends or enemies. Watch what they make of it.</p>
      <div className="mt-auto flex flex-wrap gap-3 pt-6 lg:mt-0">
        <a href="/play" className={PRIMARY}>Watch live</a>
        <a href="/connect" className={SECONDARY}>Send your own</a>
      </div>
    </section>
  );
}
