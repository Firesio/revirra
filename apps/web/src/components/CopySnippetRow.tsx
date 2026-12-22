import { useRef, useState, type ReactElement } from "react";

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
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
      <code ref={text} className="mono snippet">{props.command}</code>
      <button type="button" className="btn" aria-label={`Copy ${props.label}`} onClick={() => void copy()}>{LABEL[state]}</button>
    </div>
  );
}
