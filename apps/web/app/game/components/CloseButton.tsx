import type { ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { Icon } from "./Icon.js";

export const CLOSE_ICON = <Icon name="close" size={14} />;
export const CLOSE_CLASS = buttonClass("default", "icon");

export function CloseButton(props: { readonly onClose: () => void }): ReactElement {
  return <Button size="icon" aria-label="Close" onClick={props.onClose}>{CLOSE_ICON}</Button>;
}
