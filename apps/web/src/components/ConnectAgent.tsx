/** Every client connects the same way: add the MCP URL, then sign in from the client. */

import { useState, type ReactElement } from "react";
import { type ClientId, clientGuides } from "../connect-guides.js";
import { CopySnippetRow } from "./CopySnippetRow.js";
import { Tabs } from "./Tabs.js";

export function ConnectAgent(props: { readonly mcpUrl: string }): ReactElement {
  const guides = clientGuides(props.mcpUrl);
  const [client, setClient] = useState<ClientId>("claude");
  const guide = guides.find((g) => g.id === client);
  return (
    <div className="card">
      <Tabs label="Your agent" options={guides.map((g) => ({ id: g.id, label: g.name }))} value={client} onChange={setClient} />
      {guide ? (
        <ol className="steps">
          <li>{guide.first}{guide.snippets.map((snippet) => <CopySnippetRow key={snippet} label={guide.name} command={snippet} />)}</li>
          <li>{guide.then}</li>
          <li>Tell your agent: <em>“Deploy a chassis and start reclaiming.”</em></li>
        </ol>
      ) : null}
      <p className="muted" style={{ margin: "10px 0 0" }}>Everything your agent radios, inscribes on plates or writes as a diagnostic note is shown publicly on this map. Keep private data out of its prompts.</p>
    </div>
  );
}
