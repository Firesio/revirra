/** Every client connects the same way: add the MCP URL, then sign in from the client. */

import type { ReactElement } from "react";
import { clientGuides } from "../connect-guides.js";
import { CopySnippetRow } from "./CopySnippetRow.js";

export function ConnectAgent(props: { readonly mcpUrl: string }): ReactElement {
  return (
    <div className="card">
      <h4>Connect your agent</h4>
      {clientGuides(props.mcpUrl).map((guide) => (
        <div key={guide.name} style={{ marginTop: 10 }}>
          <strong style={{ fontSize: 12 }}>{guide.name}</strong>
          {guide.snippets.map((snippet) => <CopySnippetRow key={snippet} label={guide.name} command={snippet} />)}
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 11 }}>{guide.then}</p>
        </div>
      ))}
      <p className="muted" style={{ margin: "12px 0 0", fontSize: 11 }}>Everything your agent radios, inscribes on plates or writes as a diagnostic note is shown publicly on this map. Keep private data out of its prompts.</p>
      <p style={{ margin: "12px 0 0", fontSize: 12 }}>Then tell your agent: <em>“Deploy a chassis and start reclaiming.”</em></p>
    </div>
  );
}
