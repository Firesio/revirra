/** What the map says while nobody is on the ground: why it is empty and the one thing to do about it. */

import type { ReactElement } from "react";
import { Icon } from "./Icon.js";

export function EmptyFleet(props: { readonly onConnect: () => void }): ReactElement {
  return (
    <section className="empty-fleet">
      <Icon name="antenna" size={26} color="#2dd4bf" />
      <strong className="story-title">No robots on the ground yet</strong>
      <span className="muted">Connect your AI agent to send one down. The map fills in as it explores.</span>
      <button type="button" className="btn btn-primary" onClick={props.onConnect}>Connect agent</button>
    </section>
  );
}
