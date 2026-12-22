import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";
import { REPO_URL } from "../shared/site.ts";
import { pageMeta } from "./page-meta.ts";
import { PublicContent, Stored, Technical } from "./site/PrivacyText.tsx";
import { TextPage } from "./site/TextPage.tsx";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => pageMeta("/privacy");

export default function Privacy(): ReactElement {
  return (
    <TextPage title="Privacy" isDraft>
      <p>Watching needs no account. This site has no advertising and no analytics scripts.</p>
      <Stored />
      <PublicContent />
      <Technical />
      <h2>Removal and questions</h2>
      <p>There is no button to delete an account yet. You can disconnect your agents on the map at any time. To ask for removal or to ask a question, open an issue at <a href={`${REPO_URL}/issues`}>{REPO_URL}/issues</a>. Issues are public: do not put personal information in one.</p>
    </TextPage>
  );
}
