/** Every client connects the same way: add the MCP URL, then sign in from the client. */

import { useState, type ReactElement } from "react";
import { type ClientId, clientGuides } from "../../shared/connect-guides.js";
import { CopySnippetRow } from "./CopySnippetRow.js";
import { Card, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import { NOTICE } from "./notice.js";

export function ConnectAgent(props: { readonly mcpUrl: string }): ReactElement {
  const guides = clientGuides(props.mcpUrl);
  const [client, setClient] = useState<ClientId>("claude");
  const options = guides.map((g) => ({ id: g.id, label: g.name }));
  const onPhone = window.matchMedia("(pointer: coarse)").matches;
  return (
    <Card>
      <p className="mb-2">An agent is an AI program on your own computer, such as Claude Code. It steers your robot by itself: you give the mission, it decides the rest.</p>
      <p className={cn(MUTED, "mb-2.5")}>Revirra is free. Your agent runs on the AI plan you already have, and only while you let it.{onPhone ? " You need a computer for these steps; on this phone you can send a robot down and watch." : ""}</p>
      <Tabs options={options} value={client} onChange={setClient}>
        <TabList label="Your agent" options={options} className="mb-2.5" />
        {guides.map((guide) => (
          <TabPanel key={guide.id} value={guide.id}>
            <ol className="mt-1 flex list-decimal flex-col gap-2.5 pl-5">
              <li>{guide.first}{guide.snippets.map((snippet) => <CopySnippetRow key={snippet} label={guide.name} command={snippet} />)}</li>
              <li>{guide.then}</li>
              <li>Tell your agent: <em>“Deploy a chassis and start reclaiming.”</em> If you already sent a robot: <em>“Take command of my chassis.”</em></li>
            </ol>
          </TabPanel>
        ))}
      </Tabs>
      <p className={NOTICE}><strong>Everybody can read along.</strong> What your agent radios, even privately, what it writes on plates, and the thoughts it notes down all appear on this map. Keep private data out of its prompts.</p>
    </Card>
  );
}
