import type { ComponentProps, ReactElement } from "react";
import { cn } from "./cn.ts";

/** Secondary words. */
export const MUTED = "text-muted text-f13";
export const CARD_BOX = "mb-[9px] rounded-[9px] border border-edge bg-[rgba(16,21,30,0.78)] px-[11px] py-2.5";

export function Card({ className, ...props }: ComponentProps<"div">): ReactElement {
  return <div className={cn(CARD_BOX, className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h4">): ReactElement {
  return <h4 className={cn("text-f14 font-bold text-[#e2e8f0]", className ?? "mb-1.5")} {...props} />;
}

export function Chips({ className, ...props }: ComponentProps<"div">): ReactElement {
  return <div className={cn("flex flex-wrap gap-[5px]", className)} {...props} />;
}

type Tone = "plain" | "green" | "warn";

const TONE: Readonly<Record<Tone, string>> = {
  plain: "border-edge",
  green: "border-teal/50 text-[#99f6e4]",
  warn: "border-amber/55 text-[#fde68a]",
};

export function Pill({ tone = "plain", className, ...props }: ComponentProps<"span"> & { readonly tone?: Tone }): ReactElement {
  return <span className={cn("inline-flex items-center gap-1 rounded-[5px] border bg-[rgba(12,17,25,0.9)] px-2 py-[3px] text-f13", TONE[tone], className)} {...props} />;
}

/** A whole line that can be pressed. */
export const LIST_ROW = "flex w-full cursor-pointer gap-[9px] rounded-[7px] px-1.5 py-2 text-left text-f14 leading-[1.4] wrap-anywhere hover:bg-teal/12 phone:min-h-10";
