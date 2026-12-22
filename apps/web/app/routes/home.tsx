import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { pageMeta } from "./page-meta.ts";
import { CopyScript } from "./site/Command.tsx";
import { Hero } from "./site/Hero.tsx";
import { OneEarth } from "./site/OneEarth.tsx";
import { SayThink } from "./site/SayThink.tsx";
import { Shell } from "./site/Shell.tsx";
import { Steps } from "./site/Steps.tsx";
import { Work } from "./site/Work.tsx";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => pageMeta("/");

export default function Home(): ReactElement {
  return (
    <Shell>
      <Hero />
      <SayThink />
      <Steps />
      <Work />
      <OneEarth />
      <CopyScript />
    </Shell>
  );
}
