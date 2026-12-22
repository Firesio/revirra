import type { ComponentProps, ReactElement } from "react";
import { cn } from "./cn.ts";

type Variant = "default" | "primary" | "active";
type Size = "default" | "icon" | "mini";

const BASE = "inline-flex items-center justify-center gap-[5px] border font-semibold whitespace-nowrap select-none cursor-pointer text-f13 disabled:opacity-45 disabled:cursor-not-allowed";

const VARIANT: Readonly<Record<Variant, string>> = {
  default: "border-edge bg-[rgba(14,19,27,0.9)] enabled:hover:border-teal enabled:hover:bg-[rgba(22,31,44,0.95)]",
  primary: "border-[#fbbf24] bg-linear-135 from-[#b45309] to-[#d97706] text-[#fffbeb] font-bold shadow-[0_0_14px_rgba(245,158,11,0.28)]",
  active: "border-teal bg-[#0f766e] text-[#f0fdfa]",
};

const SIZE: Readonly<Record<Size, string>> = {
  default: "rounded-lg px-3 py-[7px] phone:min-h-10",
  icon: "size-9 shrink-0 rounded-lg phone:size-10",
  mini: "min-h-[26px] rounded-[5px] px-[7px] py-0.5 phone:min-h-10",
};

export function buttonClass(variant: Variant = "default", size: Size = "default", more?: string): string {
  return cn(BASE, VARIANT[variant], SIZE[size], more);
}

export type ButtonProps = ComponentProps<"button"> & { readonly variant?: Variant; readonly size?: Size };

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps): ReactElement {
  return <button type={type === "submit" ? "submit" : "button"} className={buttonClass(variant, size, className)} {...props} />;
}
