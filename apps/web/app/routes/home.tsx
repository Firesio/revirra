import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { pageMeta } from "./page-meta.ts";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => pageMeta("/");

export default function Home(): ReactElement {
  return (
    <main>
      <h1>Revirra</h1>
      <p>
        <a href="/play">Watch the live map</a>
      </p>
    </main>
  );
}
