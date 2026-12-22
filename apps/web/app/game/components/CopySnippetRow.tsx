import { useRef, useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";

type CopyState = "ready" | "copied" | "refused";

const LABEL: Readonly<Record<CopyState, string>> = { ready: "Copy", copied: "Copied", refused: "Selected" };

export function CopySnippetRow(props: { readonly label: string; readonly command: string }): ReactElement {
  const [state, setState] = useState<CopyState>("ready");
  const text = useRef<HTMLElement | null>(null);
  const show = (next: CopyState): void => { setState(next); window.setTimeout(() => { setState("ready"); }, 2500); };
  /** The browser may forbid copying; then the text is selected, ready for the viewer's own keys. */
  const selectText = (): void => { if (text.current) window.getSelection()?.selectAllChildren(text.current); show("refused"); };
  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(props.command); show("copied"); } catch { selectText(); }
  };
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <code ref={text} className="min-w-0 flex-1 rounded-[7px] bg-[#040d18] px-2 py-1.5 font-mono text-f13 break-all select-all">{props.command}</code>
      <Button aria-label={`Copy ${props.label}`} onClick={() => void copy()}>{LABEL[state]}</Button>
    </div>
  );
}
