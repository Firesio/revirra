import { useState, type ReactElement } from "react";
import type { SponsorSession } from "../sponsor-client.js";
import { CloseButton } from "./CloseButton.js";
import { ConnectAgent } from "./ConnectAgent.js";
import { ConnectedAgents } from "./ConnectedAgents.js";
import { DeployForm } from "./DeployForm.js";
import { Tabs, type TabOption } from "./Tabs.js";

type JoinTab = "agent" | "deploy";

const JOIN_TABS: readonly TabOption<JoinTab>[] = [{ id: "agent", label: "Connect your agent" }, { id: "deploy", label: "Deploy a chassis" }];

export function DeployModal(props: {
  readonly session: SponsorSession;
  readonly onDeployed: () => void; readonly onClose: () => void;
}): ReactElement {
  const [tab, setTab] = useState<JoinTab>("agent");
  const origin = typeof window !== "undefined" ? window.location.origin : "https://revirra.org";
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Connect Agent" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Join the reclamation</h3>
          <CloseButton onClose={props.onClose} />
        </div>
        <Tabs label="How to join" options={JOIN_TABS} value={tab} onChange={setTab} />
        {tab === "agent" ? <ConnectAgent mcpUrl={`${origin}/mcp`} /> : <DeployForm session={props.session} onDeployed={props.onDeployed} />}
        {tab === "agent" && props.session.status === "ready" ? <ConnectedAgents /> : null}
      </div>
    </div>
  );
}

export function SharePreviewModal(props: { readonly dataUrl: string; readonly onClose: () => void }): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share Card" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Say-vs-Think Card</h3>
          <CloseButton onClose={props.onClose} />
        </div>
        <img src={props.dataUrl} alt="Say vs Think Share Card" style={{ width: "100%", borderRadius: 10, border: "1px solid #334155" }} />
        <div style={{ marginTop: 10 }}>
          <a className="btn btn-primary" href={props.dataUrl} download="revirra-say-vs-think.png">Download PNG</a>
        </div>
      </div>
    </div>
  );
}
