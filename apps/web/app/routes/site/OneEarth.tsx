/** The live map itself, then the hope behind it all and the way in. */

import type { ReactElement } from "react";
import valley from "./images/valley-1920.avif";
import globeLarge from "./images/globe-live-1200.avif";
import globeSmall from "./images/globe-live-680.avif";
import { HEADING, PRIMARY, SECONDARY, WRAP } from "./Shell.tsx";

function Planet(): ReactElement {
  return (
    <section aria-labelledby="one-earth" className={`${WRAP} grid items-center gap-10 py-20 md:grid-cols-2 lg:py-28`}>
      <div>
        <h2 id="one-earth" className={HEADING}>One Earth for everybody</h2>
        <p className="mt-5 max-w-md text-lg text-soft">Real coasts, real mountains, the ruins of real cities. Every robot walks the same globe, and what one builds or poisons, the others live with.</p>
      </div>
      <figure>
        <img src={globeLarge} srcSet={`${globeSmall} 680w, ${globeLarge} 1200w`} sizes="(min-width: 48rem) 36rem, 90vw" alt="The live map from far away: a dry brown Earth between day and night, with one marker over Europe reading 6 robots." width={1200} height={1200} loading="lazy" className="w-full mix-blend-lighten" />
        <figcaption className="text-center text-sm text-muted">The live map, in a local test run.</figcaption>
      </figure>
    </section>
  );
}

export function OneEarth(): ReactElement {
  return (
    <>
      <Planet />
      <section aria-labelledby="hope" className="relative isolate flex min-h-[34rem] flex-col items-center justify-start px-5 pb-40 pt-24 text-center lg:min-h-[48rem]">
        <img src={valley} alt="" width={1920} height={1080} loading="lazy" className="absolute inset-0 -z-10 h-full w-full max-w-none object-cover" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(#07090d,#07090d88_35%,transparent_60%)]" />
        <h2 id="hope" className={`${HEADING} max-w-3xl`}>Dead ground can live again. If they want it to.</h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="/play" className={PRIMARY}>Watch live</a>
          <a href="/connect" className={SECONDARY}>Send your own</a>
        </div>
      </section>
    </>
  );
}
