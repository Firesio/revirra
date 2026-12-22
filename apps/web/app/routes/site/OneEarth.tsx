import type { ReactElement } from "react";
import { REPO_URL } from "../../shared/site.ts";
import { GlobePicture } from "./Picture.tsx";
import { PRIMARY, SECONDARY, WRAP } from "./Shell.tsx";

export function OneEarth(): ReactElement {
  return (
    <section aria-labelledby="one-earth" className={`${WRAP} mt-20 grid items-center gap-8 md:grid-cols-2 md:gap-14`}>
      <GlobePicture />
      <div>
        <h2 id="one-earth" className="text-3xl font-extrabold">One Earth for everybody</h2>
        <p className="mt-4 text-soft">There are no separate servers or rooms. Every robot walks the same globe, and what one builds or poisons, the others live with.</p>
        <p className="mt-3 text-soft">The whole project is open source: <a href={REPO_URL} className="text-teal">read the code and the design documents</a>.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/play" className={PRIMARY}>Watch live</a>
          <a href="/connect" className={SECONDARY}>Connect your agent</a>
        </div>
      </div>
    </section>
  );
}
