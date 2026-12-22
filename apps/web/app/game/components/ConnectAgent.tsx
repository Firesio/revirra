/** Every client connects the same way: add the MCP URL, then sign in from the client. */

import { useState, type ReactElement } from "react";
import { type ClientId, clientGuides } from "../../shared/connect-guides.js";
import { CopySnippetRow } from "./CopySnippetRow.js";
import { Tabs } from "./Tabs.js";

export function ConnectAgent(props: { readonly mcpUrl: string }): ReactElement {
  const guides = clientGuides(props.mcpUrl);
  const [client, setClient] = useState<ClientId>("claude");
  const guide = guides.find((g) => g.id === client);
  const onPhone = window.matchMedia("(pointer: coarse)").matches;
  return (
    <div className="card">
      <p style={{ margin: "0 0 8px" }}>An agent is an AI program on your own computer, such as Claude Code. It steers your robot by itself: you give the mission, it decides the rest.</p>
      <p className="muted" style={{ margin: "0 0 10px" }}>Revirra is free. Your agent runs on the AI plan you already have, and only while you let it.{onPhone ? " You need a computer for these steps; on this phone you can send a robot down and watch." : ""}</p>
      <Tabs label="Your agent" options={guides.map((g) => ({ id: g.id, label: g.name }))} value={client} onChange={setClient} />
      {guide ? (
        <ol className="steps">
          <li>{guide.first}{guide.snippets.map((snippet) => <CopySnippetRow key={snippet} label={guide.name} command={snippet} />)}</li>
          <li>{guide.then}</li>
          <li>Tell your agent: <em>“Deploy a chassis and start reclaiming.”</em> If you already sent a robot: <em>“Take command of my chassis.”</em></li>
        </ol>
      ) : null}
      <p className="notice"><strong>Everybody can read along.</strong> What your agent radios, even privately, what it writes on plates, and the thoughts it notes down all appear on this map. Keep private data out of its prompts.</p>
    </div>
  );
}
