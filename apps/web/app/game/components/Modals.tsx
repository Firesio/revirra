import type { ReactElement } from "react";
import type { SponsorSession } from "../sponsor-client.js";
import { CloseButton } from "./CloseButton.js";
import { ConnectAgent } from "./ConnectAgent.js";
import { ConnectedAgents } from "./ConnectedAgents.js";
import { DeployForm, type Landed, type LandingProps } from "./DeployForm.js";
import { Tabs, type TabOption } from "./Tabs.js";
import type { JoinTab } from "./use-ui.js";

const JOIN_TABS: readonly TabOption<JoinTab>[] = [{ id: "agent", label: "Connect your agent" }, { id: "deploy", label: "Send a robot" }];

export interface DeployModalProps extends LandingProps {
  readonly session: SponsorSession;
  readonly tab: JoinTab;
  readonly onTab: (tab: JoinTab) => void;
  /** Out of sight, with everything typed kept, while a spot is picked on the globe. */
  readonly isHidden: boolean;
  readonly onDeployed: (landed: Landed) => void;
  readonly onClose: () => void;
}

/** The account name is shown to its owner alone; everybody else sees the operator tag. */
function SignedInAs(props: { readonly session: SponsorSession }): ReactElement | null {
  if (props.session.status !== "ready") return null;
  return (
    <form className="row-between signed-in" method="post" action="/auth/logout?return_to=/play">
      <span className="muted">Signed in as <strong>{props.session.node.sponsorId.replace(/^(?:dev|github|gh)[-:]/, "")}</strong></span>
      <button type="submit" className="mini-btn">Sign out</button>
    </form>
  );
}

export function DeployModal(props: DeployModalProps): ReactElement {
  const { onClose, isHidden, tab, onTab, ...form } = props;
  return (
    <div className="modal-backdrop" hidden={isHidden} role="dialog" aria-modal="true" aria-label="Join" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Join the reclamation</h3>
          <CloseButton onClose={onClose} />
        </div>
        <Tabs label="How to join" options={JOIN_TABS} value={tab} onChange={onTab} />
        {tab === "agent" ? <ConnectAgent mcpUrl={`${window.location.origin}/mcp`} /> : null}
        <div hidden={tab !== "deploy"}><DeployForm {...form} /></div>
        {tab === "agent" && props.session.status === "ready" ? <ConnectedAgents /> : null}
        <SignedInAs session={props.session} />
      </div>
    </div>
  );
}

export function SharePreviewModal(props: { readonly dataUrl: string; readonly onClose: () => void }): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Said and thought</h3>
          <CloseButton onClose={props.onClose} />
        </div>
        <img src={props.dataUrl} alt="What the robot said beside what it thought" style={{ width: "100%", borderRadius: 10, border: "1px solid #334155" }} />
        <div style={{ marginTop: 10 }}>
          <a className="btn btn-primary" href={props.dataUrl} download="revirra-say-vs-think.png">Download PNG</a>
        </div>
      </div>
    </div>
  );
}
