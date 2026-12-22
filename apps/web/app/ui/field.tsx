import type { ComponentProps, ReactElement } from "react";
import { cn } from "./cn.ts";

const INPUT = "w-full rounded-[7px] border border-edge bg-[#04070c] px-2.5 py-2 text-f14 phone:min-h-10";

export function Input({ className, ...props }: ComponentProps<"input">): ReactElement {
  return <input className={cn(INPUT, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">): ReactElement {
  return <textarea className={cn(INPUT, "resize-y", className)} {...props} />;
}

export function Field({ className, ...props }: ComponentProps<"div">): ReactElement {
  return <div className={cn("mb-3.5 flex flex-col gap-[5px]", className)} {...props} />;
}

export const FIELD_LABEL = "font-bold text-[#e2e8f0]";
