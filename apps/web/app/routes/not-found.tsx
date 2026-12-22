import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { PRIMARY, SECONDARY, Shell, WRAP } from "./site/Shell.tsx";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => [
  { title: "Page not found · Revirra" },
  { name: "description", content: "There is no page at this address." },
  { name: "robots", content: "noindex" },
];

export default function NotFound(): ReactElement {
  return (
    <Shell>
      <section className={`${WRAP} py-20`}>
        <p className="font-mono text-sm text-rust">404 · no signal</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-extrabold tracking-tight sm:text-5xl">Nothing on the ground at this address</h1>
        <p className="mt-4 max-w-xl text-soft">The link may be old or mistyped. The Earth is still where you left it.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="/play" className={PRIMARY}>Watch live</a>
          <a href="/" className={SECONDARY}>Back to the start</a>
        </div>
      </section>
    </Shell>
  );
}
