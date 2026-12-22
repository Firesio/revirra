import type { ReactElement } from "react";
import { Icon } from "./Icon.js";

export function CloseButton(props: { readonly onClose: () => void }): ReactElement {
  return <button type="button" className="btn btn-icon" title="Close (Esc)" aria-label="Close" onClick={props.onClose}><Icon name="close" size={14} /></button>;
}
