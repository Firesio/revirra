import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { pageMeta } from "./page-meta.ts";
import { CopyScript } from "./site/Command.tsx";
import { Crew } from "./site/Crew.tsx";
import { Laws } from "./site/Laws.tsx";
import { OneEarth } from "./site/OneEarth.tsx";
import { Radio } from "./site/Radio.tsx";
import { Shell } from "./site/Shell.tsx";
import { Steps } from "./site/Steps.tsx";
import { TitleScreen } from "./site/TitleScreen.tsx";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => pageMeta("/");

export default function Home(): ReactElement {
  return (
    <Shell hasTitleScreen>
      <TitleScreen />
      <Radio />
      <Laws />
      <Crew />
      <Steps />
      <OneEarth />
      <CopyScript />
    </Shell>
  );
}
