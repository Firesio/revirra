/** A modal dialog: it holds the focus, closes on Esc or a press outside, and gives the focus back. */

import { Close, Content, Description, Overlay, Portal, Root, Title } from "@radix-ui/react-dialog";
import { useRef, type ReactElement, type ReactNode } from "react";

export interface DialogProps {
  readonly title: string;
  readonly open?: boolean;
  readonly onClose: () => void;
  readonly closeIcon: ReactNode;
  readonly closeClass: string;
  /** Takes the focus when the element that opened the dialog is gone. */
  readonly fallbackFocus: string;
  readonly children: ReactNode;
}

/** The dialog is opened by state, not by a Radix trigger, so it remembers the opener itself. */
function useReturnFocus(fallback: string) {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: (): void => { opener.current = document.activeElement; },
    onCloseAutoFocus: (event: Event): void => {
      event.preventDefault();
      const from = opener.current;
      const to = from instanceof HTMLElement && from.isConnected && from !== document.body ? from : document.querySelector<HTMLElement>(fallback);
      to?.focus();
    },
  };
}

/** The same over the whole window, for something to look at before the map. The page draws its own heading. */
export function Screen(props: { readonly title: string; readonly onClose: () => void; readonly fallbackFocus: string; readonly children: ReactNode }): ReactElement {
  const focus = useReturnFocus(props.fallbackFocus);
  return (
    <Root open onOpenChange={(open) => { if (!open) props.onClose(); }}>
      <Portal>
        <Content {...focus} className="fixed inset-0 z-40 overflow-x-hidden overflow-y-auto bg-bg text-f16 leading-[1.5]" onInteractOutside={(e) => { e.preventDefault(); }}>
          <Title className="sr-only">{props.title}</Title>
          <Description className="sr-only">{props.title}</Description>
          {props.children}
        </Content>
      </Portal>
    </Root>
  );
}

export function Dialog(props: DialogProps): ReactElement {
  const focus = useReturnFocus(props.fallbackFocus);
  return (
    <Root open={props.open ?? true} onOpenChange={(open) => { if (!open) props.onClose(); }}>
      <Portal>
        <Overlay className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(2,4,8,0.82)] p-4 phone:items-end phone:p-0">
          <Content {...focus} className="max-h-[88vh] w-[min(540px,100%)] overflow-y-auto rounded-xl border border-line bg-solid p-[18px] text-f14 leading-[1.45] shadow-hud phone:rounded-t-[14px] phone:rounded-b-none">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Title className="text-[1.17em] font-bold">{props.title}</Title>
              <Close className={props.closeClass} aria-label="Close">{props.closeIcon}</Close>
            </div>
            <Description className="sr-only">{props.title}</Description>
            {props.children}
          </Content>
        </Overlay>
      </Portal>
    </Root>
  );
}
