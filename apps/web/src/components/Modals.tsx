import type { ReactElement } from "react";
import type { SponsorSession } from "../sponsor-client.js";
import { ConnectAgent } from "./ConnectAgent.js";
import { ConnectedAgents } from "./ConnectedAgents.js";
import { DeployForm } from "./DeployForm.js";

export function DeployModal(props: {
  readonly session: SponsorSession;
  readonly onDeployed: () => void; readonly onClose: () => void;
}): ReactElement {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://revirra.org";
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Connect Agent" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Join the reclamation</h3>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        <ConnectAgent mcpUrl={`${origin}/mcp`} />
        {props.session.status === "ready" ? <ConnectedAgents /> : null}
        <DeployForm session={props.session} onDeployed={props.onDeployed} />
      </div>
    </div>
  );
}

export function SharePreviewModal(props: { readonly dataUrl: string; readonly onClose: () => void }): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share Card" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Say-vs-Think Card</h3>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        <img src={props.dataUrl} alt="Say vs Think Share Card" style={{ width: "100%", borderRadius: 10, border: "1px solid #334155" }} />
        <div style={{ marginTop: 10 }}>
          <a className="btn btn-primary" href={props.dataUrl} download="revirra-say-vs-think.png">Download PNG</a>
        </div>
      </div>
    </div>
  );
}
