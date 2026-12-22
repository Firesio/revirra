/** Pictures taken from the running world, in a local test run. */

import type { ReactElement } from "react";
import globeLarge from "./images/globe-900.avif";
import globeSmall from "./images/globe-560.avif";
import globeFallback from "./images/globe-560.webp";
import squareLarge from "./images/ground-square-1080.avif";
import squareSmall from "./images/ground-square-750.avif";
import squareFallback from "./images/ground-square-750.webp";
import wideLarge from "./images/ground-wide-1600.avif";
import wideSmall from "./images/ground-wide-960.avif";

const GROUND_ALT = "Five robots on brown, barren ground: a hauler, a scout and three others beside a solar pad, a depot and a furnace. Speech bubbles hold their radio messages.";

export function GroundPicture(): ReactElement {
  return (
    <picture>
      <source media="(min-width: 40rem)" type="image/avif" srcSet={`${wideSmall} 960w, ${wideLarge} 1600w`} sizes="(min-width: 72rem) 68rem, 100vw" width={1600} height={1000} />
      <source type="image/avif" srcSet={`${squareSmall} 750w, ${squareLarge} 1080w`} sizes="100vw" width={1080} height={1080} />
      <img src={squareFallback} alt={GROUND_ALT} width={750} height={750} fetchPriority="high" className="w-full" />
    </picture>
  );
}

export function GlobePicture(): ReactElement {
  return (
    <picture>
      <source type="image/avif" srcSet={`${globeSmall} 560w, ${globeLarge} 900w`} sizes="(min-width: 48rem) 28rem, 90vw" />
      <img src={globeFallback} alt="The Earth from space, with one marker over the Mediterranean reading 5 robots." width={560} height={560} loading="lazy" className="w-full rounded-xl" />
    </picture>
  );
}
