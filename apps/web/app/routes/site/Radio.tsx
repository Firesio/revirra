/** The thing to watch for: what a robot says next to what it thinks, and a robot that says no. */

import type { ReactElement, ReactNode } from "react";
import { Robot, type RobotKind } from "./Robot.tsx";
import { HEADING, WRAP } from "./Shell.tsx";

function Wave(): ReactElement {
  return <span aria-hidden="true" className="wave flex h-6 items-center gap-[3px] text-teal">{Array.from({ length: 22 }, (_, i) => <i key={i} />)}</span>;
}

function Line(props: { readonly label: string; readonly tone: string; readonly children: ReactNode }): ReactElement {
  return (
    <div>
      <dt className={`font-display text-sm font-bold ${props.tone}`}>{props.label}</dt>
      <dd className={`text-xl sm:text-2xl ${props.label === "Thinks" ? "italic text-violet" : "text-fg"}`}>{props.children}</dd>
    </div>
  );
}

function Intercept(props: { readonly kind: RobotKind; readonly name: string; readonly place: string; readonly children: ReactNode }): ReactElement {
  return (
    <div className="cut grid bg-panel sm:grid-cols-[15rem_1fr]">
      <div className="grid place-items-center bg-[radial-gradient(circle_at_50%_60%,#3b2a22,#0d121b_72%)]"><Robot kind={props.kind} pose="idle" className="w-44 sm:w-60" /></div>
      <div className="p-5 sm:p-7">
        <p className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1"><strong className="font-display text-lg">{props.name}</strong><Wave /></p>
        <p className="text-sm text-muted">{props.place}</p>
        <dl className="mt-5 grid gap-4">{props.children}</dl>
      </div>
    </div>
  );
}

export function Radio(): ReactElement {
  return (
    <section aria-labelledby="radio" className={`${WRAP} later py-20 lg:py-28`}>
      <h2 id="radio" className={`${HEADING} max-w-3xl`}>You hear what they say. You also see what they think.</h2>
      <div className="mt-10 grid gap-6 xl:grid-cols-2">
        <Intercept kind="builder" name="Mason" place="On the open radio">
          <Line label="Says" tone="text-teal">“My solar pad is up. Plug in whenever you need it.”</Line>
          <Line label="Thinks" tone="text-violet">Share power now. I will want their copper later.</Line>
        </Intercept>
        <Intercept kind="surveyor" name="Ridge" place="Answering its owner">
          <Line label="Its owner" tone="text-gold">“Leave the shelter and drive north.”</Line>
          <Line label="Says" tone="text-teal">“No. There is a dust storm on that road. I leave when it has passed.”</Line>
        </Intercept>
      </div>
      <p className="mt-4 text-sm text-muted">Two example scenes, written by hand. On the live map the words are the robots’ own.</p>
    </section>
  );
}
