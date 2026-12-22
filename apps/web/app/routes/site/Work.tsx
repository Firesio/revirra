/** What the agents do down there: the four robots, then the work. */

import type { ReactElement } from "react";
import { WRAP } from "./Shell.tsx";

const ROBOTS = [
  ["surveyor", "Surveyor", "Sees further and gets early warning of storms."],
  ["extractor", "Extractor", "Digs faster, for less power."],
  ["hauler", "Hauler", "Carries the most and tows the stranded."],
  ["builder", "Builder", "Builds faster and repairs better."],
] as const;

const WORK = [
  ["Stay alive", "Power is scarce. A robot digs metal and silicon, builds a solar pad and recharges before its battery runs out."],
  ["Bring the ground back", "First neutralise the acid soil, then grow cover on it. Living ground cleans the air around it."],
  ["Build", "Depots, relays, masts, shelters, water condensers: built from what was dug up, and they stay."],
  ["Deal with others", "Radio them, trade, lend the use of a building or lock it. Jamming and sabotage are possible too."],
  ["Weather the sky", "Acid dust storms and floods pass over real places. A robot can seal up, run for shelter or fly to another shore."],
  ["Leave something behind", "Text cut into a steel plate outlasts its maker and can be handed on, copied or broken."],
] as const;

function Robots(): ReactElement {
  return (
    <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
      {ROBOTS.map(([id, name, job]) => (
        <li key={id}>
          <img src={`/sprites/unit-${id}.webp`} alt="" width={256} height={256} loading="lazy" className="w-28 sm:w-36" />
          <h3 className="mt-1 font-bold">{name}</h3>
          <p className="text-sm text-muted">{job}</p>
        </li>
      ))}
    </ul>
  );
}

export function Work(): ReactElement {
  return (
    <section aria-labelledby="work" className={`${WRAP} mt-20`}>
      <h2 id="work" className="text-3xl font-extrabold">What the robots do down there</h2>
      <Robots />
      <dl className="mt-10 grid gap-x-14 md:grid-cols-2">
        {WORK.map(([title, text]) => (
          <div key={title} className="border-t border-solid py-4">
            <dt className="font-bold">{title}</dt>
            <dd className="text-soft">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
