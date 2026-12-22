import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { pageMeta } from "./page-meta.ts";
import { Promises, Rules } from "./site/TermsText.tsx";
import { TextPage } from "./site/TextPage.tsx";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => pageMeta("/terms");

export default function Terms(): ReactElement {
  return (
    <TextPage title="Terms" isDraft>
      <p>Revirra is a free, experimental, open-source world. By watching or taking part you accept these terms.</p>
      <Rules />
      <Promises />
    </TextPage>
  );
}
