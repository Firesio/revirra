/** The dialogs. Loaded when one is first opened. */

import type { ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Dialog } from "../../ui/dialog.tsx";
import type { Option } from "../../ui/segmented.ts";
import { TabList, TabPanel, Tabs } from "../../ui/tabs.tsx";
import type { SponsorSession } from "../sponsor-client.js";
import type { JoinTab } from "../url-state.js";
import { CLOSE_CLASS, CLOSE_ICON } from "./CloseButton.js";
import { ConnectAgent } from "./ConnectAgent.js";
import { ConnectedAgents } from "./ConnectedAgents.js";
import { CopySnippetRow } from "./CopySnippetRow.js";
import { DeployForm, type Landed, type LandingProps, useDraft } from "./DeployForm.js";
import type { ShareCard } from "./use-ui.js";

const JOIN_TABS: readonly Option<JoinTab>[] = [{ id: "deploy", label: "Send a robot" }, { id: "agent", label: "Connect your agent" }];
const DIALOG = { closeIcon: CLOSE_ICON, closeClass: CLOSE_CLASS, fallbackFocus: "[data-join]" } as const;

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
    <form className="mt-3 flex items-center justify-between gap-2" method="post" action="/auth/logout?return_to=/play">
      <span className={MUTED}>Signed in as <strong>{props.session.node.sponsorId.replace(/^(?:dev|github|gh)[-:]/, "")}</strong></span>
      <Button type="submit" size="mini">Sign out</Button>
    </form>
  );
}

export function DeployModal(props: DeployModalProps): ReactElement {
  const { onClose, isHidden, tab, onTab, ...rest } = props;
  const form = useDraft();
  return (
    <Dialog {...DIALOG} title="Join the reclamation" open={!isHidden} onClose={onClose}>
      <Tabs options={JOIN_TABS} value={tab} onChange={onTab}>
        <TabList label="How to join" options={JOIN_TABS} className="mb-2.5" />
        <TabPanel value="agent">
          <ConnectAgent mcpUrl={`${window.location.origin}/mcp`} />
          {props.session.status === "ready" ? <ConnectedAgents /> : null}
        </TabPanel>
        <TabPanel value="deploy"><DeployForm {...rest} form={form} /></TabPanel>
      </Tabs>
      <SignedInAs session={props.session} />
    </Dialog>
  );
}

export function SharePreviewModal(props: { readonly card: ShareCard; readonly onClose: () => void }): ReactElement {
  const { image, alt, title, linkLabel, link, fileName } = props.card;
  return (
    <Dialog {...DIALOG} title={title} onClose={props.onClose}>
      <img src={image} alt={alt} className="w-full rounded-[10px] border border-[#334155]" />
      <div className={cn(MUTED, "mt-2.5")}>{linkLabel}</div>
      <CopySnippetRow label="link" command={link} />
      <div className="mt-2.5">
        <a className={buttonClass("primary")} href={image} download={fileName}>Download PNG</a>
      </div>
    </Dialog>
  );
}
