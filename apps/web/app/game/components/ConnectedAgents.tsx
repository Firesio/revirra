/** Which MCP clients hold access to this sponsor's node, with a way to cut each one off. */

import { useCallback, useEffect, useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CardTitle, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { disconnectAgent, fetchConnectedAgents, type ConnectedAgent } from "../sponsor-client.js";

export function ConnectedAgents(): ReactElement | null {
  const [agents, setAgents] = useState<readonly ConnectedAgent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (): Promise<void> => { setAgents(await fetchConnectedAgents()); }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const cutOff = async (id: string): Promise<void> => {
    setFailed(!(await disconnectAgent(id)));
    await refresh();
  };
  if (!agents || agents.length === 0) return null;
  return (
    <Card>
      <CardTitle>Connected agents</CardTitle>
      {agents.map((agent) => (
        <div key={agent.connectionId} className="mt-1.5 flex items-center justify-between gap-2">
          <span><strong>{agent.clientName}</strong> <span className={MUTED}>since {new Date(agent.connectedAtMs).toLocaleDateString()}</span></span>
          <Button size="mini" aria-label={`Disconnect ${agent.clientName}`} onClick={() => void cutOff(agent.connectionId)}>Disconnect</Button>
        </div>
      ))}
      <p className={cn("mt-2", MUTED)}>Disconnecting can take up to a minute to reach every location.</p>
      {failed ? <Pill tone="warn" className="mt-2" role="alert">Could not disconnect. Try again.</Pill> : null}
    </Card>
  );
}
