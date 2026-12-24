/** The look of the screens somebody finds on coming back. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";

export const SOFT = "text-[#a3b1c4]";
export const HEADING = "text-f16 font-bold text-[#a3b1c4]";
export const PAGE = "mx-auto max-w-[1200px] px-10 phone:px-5";

/** The display face holds no other signs than these. */
const PLAIN_LATIN = /^[\x20-\x7e‘’“”…]*$/;
const LONG_LINE = 90;

export const displayFace = (text: string): string | false => PLAIN_LATIN.test(text) && "font-display";

/** The one line at the top, in somebody's own words where there are any. */
export function BigLine(props: { readonly text: string }): ReactElement {
  const { text } = props;
  return <h1 className={cn("max-w-[30ch] leading-[1.18] font-bold text-balance wrap-anywhere", displayFace(text), text.length > LONG_LINE ? "text-[clamp(1.4rem,2.6vw,2.1rem)]" : "text-[clamp(1.7rem,4vw,3rem)]")}>{text}</h1>;
}
