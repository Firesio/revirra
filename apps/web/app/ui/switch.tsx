import { Root, Thumb } from "@radix-ui/react-switch";
import type { ReactElement } from "react";

/** The whole row is the switch, so it is easy to hit. */
export function SwitchRow(props: { readonly label: string; readonly on: boolean; readonly onChange: (next: boolean) => void }): ReactElement {
  return (
    <Root checked={props.on} onCheckedChange={props.onChange} className="group flex w-full cursor-pointer items-center justify-between py-2 text-f14 font-semibold phone:min-h-10">
      <span>{props.label}</span>
      <span className="block h-5 w-[34px] rounded-full bg-[#334155] p-[3px] transition-colors group-data-[state=checked]:bg-[#0f766e]">
        <Thumb className="block size-3.5 rounded-full bg-[#cbd5e1] transition-transform data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-[#f0fdfa]" />
      </span>
    </Root>
  );
}
