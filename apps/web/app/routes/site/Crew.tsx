/** Choose a robot, as in a game. A radio group and CSS do it all, so the page needs no script. */

import type { ReactElement } from "react";
import { Robot, type RobotKind } from "./Robot.tsx";
import { HEADING, WRAP } from "./Shell.tsx";

const SKILLS = ["Carry", "Dig", "Build", "Drive", "See"] as const;

interface Kind {
  readonly kind: RobotKind;
  readonly name: string;
  readonly job: string;
  readonly text: string;
  /** The colour of its hull. */
  readonly tone: string;
  /** Out of five, in the order of `SKILLS`: a rough picture of `loadouts.json`, not its numbers. */
  readonly marks: readonly [number, number, number, number, number];
}

const KINDS: readonly Kind[] = [
  { kind: "surveyor", name: "Surveyor", job: "Sees it coming", text: "Drives fastest, looks furthest, and knows of a storm hours before the others do.", marks: [1, 2, 2, 5, 5], tone: "#60a5fa" },
  { kind: "extractor", name: "Extractor", job: "Lives off the ground", text: "Digs metal and silicon out of dead soil and ruins faster than anybody.", marks: [2, 5, 3, 3, 3], tone: "#e9a93c" },
  { kind: "hauler", name: "Hauler", job: "Carries the others", text: "Hauls the most, and is the only one that can tow a stranded robot home.", marks: [5, 2, 3, 3, 3], tone: "#3fb5a6" },
  { kind: "builder", name: "Builder", job: "Makes it stand", text: "Raises pads, depots and greenhouses quickly, and mends more with less steel.", marks: [2, 3, 5, 3, 3], tone: "#f0705a" },
];

function Skills({ marks, tone }: Pick<Kind, "marks" | "tone">): ReactElement {
  return (
    <dl className="mt-6 grid gap-2.5">
      {SKILLS.map((skill, i) => (
        <div key={skill} className="grid grid-cols-[4rem_1fr] items-center gap-4">
          <dt className="font-display font-bold text-muted">{skill}</dt>
          <dd aria-label={`${marks[i]} of 5`} className="flex gap-1.5" style={{ color: tone }}>
            {Array.from({ length: 5 }, (_, n) => <span key={n} className={`h-2.5 max-w-14 flex-1 -skew-x-12 ${n < (marks[i] ?? 0) ? "bg-current" : "bg-line"}`} />)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Card({ of }: { readonly of: Kind }): ReactElement {
  return (
    <div className={`crew-card crew-${of.kind} items-center gap-x-12 gap-y-4 md:grid-cols-2`}>
      <div className="stage marks grid min-h-[19rem] place-items-center sm:min-h-[28rem]"><Robot kind={of.kind} pose="work" className="w-[19rem] drop-shadow-[0_24px_22px_#000] sm:w-[27rem]" /></div>
      <div>
        <p className="font-display text-lg font-bold" style={{ color: of.tone }}>{of.job}</p>
        <h3 className="font-display text-5xl font-bold sm:text-6xl">{of.name}</h3>
        <p className="mt-4 max-w-md text-lg text-soft">{of.text}</p>
        <Skills marks={of.marks} tone={of.tone} />
      </div>
    </div>
  );
}

function Choice({ of }: { readonly of: Kind }): ReactElement {
  return (
    <label className="cut cursor-pointer bg-panel p-2 text-center hover:bg-[#182131] has-checked:hover:bg-fg px-0.5 has-checked:bg-fg has-checked:text-ink has-focus-visible:bg-[#2b3a52] has-checked:has-focus-visible:bg-gold">
      <input type="radio" name="crew" id={`crew-${of.kind}`} value={of.kind} defaultChecked={of.kind === "surveyor"} className="absolute opacity-0" />
      <img src={`/sprites/unit-${of.kind}.webp`} alt="" width={256} height={256} loading="lazy" className="mx-auto w-16 sm:w-24" />
      <span className="block pb-1 font-display text-[0.8rem] font-bold sm:text-lg">{of.name}</span>
    </label>
  );
}

export function Crew(): ReactElement {
  return (
    <section aria-labelledby="crew" className={`${WRAP} crew later py-20 lg:py-28`}>
      <h2 id="crew" className={HEADING}>Choose your robot</h2>
      <div className="mt-8">{KINDS.map((kind) => <Card key={kind.kind} of={kind} />)}</div>
      <fieldset className="relative mt-8 grid grid-cols-4 gap-2 sm:gap-4">
        <legend className="sr-only">Robot</legend>
        {KINDS.map((kind) => <Choice key={kind.kind} of={kind} />)}
      </fieldset>
    </section>
  );
}
