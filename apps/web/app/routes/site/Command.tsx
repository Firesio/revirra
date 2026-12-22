/** A command to copy. The one script of these pages; without it the text is simply selected by hand. */

import type { ReactElement } from "react";

const COPY_SCRIPT = `document.addEventListener("click",async(e)=>{const b=e.target.closest(".copy-button");if(!b)return;const c=b.previousElementSibling;try{await navigator.clipboard.writeText(c.textContent);b.textContent="Copied"}catch{getSelection().selectAllChildren(c);b.textContent="Selected"}setTimeout(()=>{b.textContent="Copy"},2500)})`;

/** Rendered once on a page that has commands. */
export function CopyScript(): ReactElement {
  return <script dangerouslySetInnerHTML={{ __html: COPY_SCRIPT }} />;
}

export function Command(props: { readonly text: string; readonly label: string }): ReactElement {
  return (
    <div className="mt-3 flex min-w-0 items-start gap-3 rounded-lg border border-solid bg-panel p-3">
      <code className="min-w-0 flex-1 self-center font-mono [overflow-wrap:anywhere] text-[0.8125rem] text-fg">{props.text}</code>
      <button type="button" className="copy-button shrink-0 rounded-md border border-solid !border-[#475569] bg-transparent px-3 py-1 text-sm font-semibold text-soft hover:!border-teal" aria-label={`Copy the command for ${props.label}`}>Copy</button>
    </div>
  );
}
