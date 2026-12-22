/** A narrow page of text under one heading. */

import type { ReactElement, ReactNode } from "react";
import { Shell, WRAP } from "./Shell.tsx";

export function TextPage(props: { readonly title: string; readonly isDraft?: boolean; readonly children: ReactNode }): ReactElement {
  return (
    <Shell>
      <article className={`${WRAP} !max-w-3xl pt-8`}>
        {props.isDraft ? (
          <p role="note" className="mb-6 rounded-lg border border-solid !border-gold bg-panel p-4 text-sm"><strong className="text-gold">Draft.</strong> The project owner has not reviewed this text yet. It describes what the code does today and may change.</p>
        ) : null}
        <h1 className="text-4xl font-extrabold tracking-tight">{props.title}</h1>
        <div className="prose">{props.children}</div>
      </article>
    </Shell>
  );
}
