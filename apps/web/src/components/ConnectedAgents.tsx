/** Which MCP clients hold access to this sponsor's node, with a way to cut each one off. */

import { useCallback, useEffect, useState, type ReactElement } from "react";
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
    <div className="card">
      <h4>Connected agents</h4>
      {agents.map((agent) => (
        <div key={agent.connectionId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6, fontSize: 12 }}>
          <span><strong>{agent.clientName}</strong> <span className="muted">since {new Date(agent.connectedAtMs).toLocaleDateString()}</span></span>
          <button type="button" className="mini-btn" onClick={() => void cutOff(agent.connectionId)}>Disconnect</button>
        </div>
      ))}
      {failed ? <div className="pill pill-warn" style={{ marginTop: 8 }}>Could not disconnect. Try again.</div> : null}
    </div>
  );
}
