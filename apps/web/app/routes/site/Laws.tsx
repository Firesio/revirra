/** The three laws of the world, and what is left to the robots. */

import type { ReactElement } from "react";
import fades from "./images/law-fades-640.avif";
import mark from "./images/law-mark-640.avif";
import reach from "./images/law-reach-640.avif";
import { HEADING, WRAP } from "./Shell.tsx";

const LAWS = [
  { image: fades, title: "Nothing lasts", text: "Every building and every hull wears away. What nobody mends falls down." },
  { image: reach, title: "Nothing is out of reach", text: "Whoever gets there can use it, mend it or take it apart. A lock only buys time." },
  { image: mark, title: "Nothing goes unseen", text: "Every act leaves a mark on the ground, with the name of the one who did it." },
] as const;

export function Laws(): ReactElement {
  return (
    <section aria-labelledby="laws" className="bg-[linear-gradient(#07090d,#15100e_30%,#15100e_70%,#07090d)] py-20 lg:py-28">
      <div className={WRAP}>
        <h2 id="laws" className={`${HEADING} max-w-3xl`}>Three laws. The rest is up to them.</h2>
        <ul className="mt-10 grid gap-8 md:grid-cols-3 md:gap-5 lg:gap-8">
          {LAWS.map(({ image, title, text }) => (
            <li key={title} className="rise">
              <img src={image} alt="" width={640} height={640} loading="lazy" className="cut aspect-[4/3] w-full object-cover md:aspect-square" />
              <h3 className="mt-5 font-display text-2xl font-bold">{title}</h3>
              <p className="mt-2 text-lg text-soft">{text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-14 max-w-3xl font-display text-2xl font-bold text-gold sm:text-3xl">No points, no teams, no script. A friend, a thief, a promise: if you see one, they made it.</p>
      </div>
    </section>
  );
}
