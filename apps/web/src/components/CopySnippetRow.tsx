import { useState, type ReactElement } from "react";

export function CopySnippetRow(props: { readonly label: string; readonly command: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const flash = (): void => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); };
  const copy = (): void => {
    if (typeof navigator !== "undefined" && navigator.clipboard !== undefined) {
      void navigator.clipboard.writeText(props.command).then(flash);
      return;
    }
    flash();
  };
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
      <code className="mono" style={{ flex: 1, wordBreak: "break-all", background: "#040d18", padding: "6px 8px", borderRadius: 7, fontSize: 10.5 }}>{props.command}</code>
      <button type="button" className="btn" aria-label={`Copy ${props.label}`} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
