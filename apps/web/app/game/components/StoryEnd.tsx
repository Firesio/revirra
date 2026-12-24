/** After the last scene: what has become of everybody in it, and where to go from here. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { humanizeAgentText } from "../display-format.js";
import { endingOf } from "../tale.js";
import type { TaleDetail, TaleView, UnitView } from "../types.js";
import { FollowButton } from "./FollowButton.js";
import type { Follows } from "./use-follows.js";

export interface StoryEndProps {
  readonly tale: TaleDetail;
  readonly units: readonly UnitView[];
  readonly follows: Pick<Follows, "has" | "toggle">;
  /** Their own robots are in the bar at the bottom already. */
  readonly ownedIds: readonly string[];
  /** Somebody who never read what this is. */
  readonly isNew: boolean;
  readonly next: TaleView | undefined;
  readonly onNext: (tale: TaleView) => void;
  readonly onAgain: () => void;
  readonly onShare: () => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onJoin: () => void;
  readonly onClose: () => void;
}

const TONE = { lost: "text-danger", good: "text-teal", open: "text-warn" } as const;

function Member(props: StoryEndProps & { readonly one: TaleDetail["now"][number] }): ReactElement {
  const { one, units, follows, ownedIds } = props;
  const isThere = units.some((u) => u.unitId === one.unitId);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/12 py-2">
      <span className="size-2.5 flex-none rounded-full" style={{ background: one.color }} />
      <p className="min-w-0 flex-1 basis-56 leading-[1.4]"><strong>{one.callsign}</strong> {humanizeAgentText(one.text)}</p>
      {isThere ? <span className="flex gap-1.5"><Button onClick={() => { props.onShowUnit(one.unitId); }}>Watch it now</Button>{ownedIds.includes(one.unitId) ? null : <FollowButton follows={follows} unit={one} />}</span> : null}
    </li>
  );
}

export function StoryEnd(props: StoryEndProps): ReactElement {
  const { tale, next } = props;
  const ending = endingOf(tale);
  return (
    <div className="flex max-h-[62vh] flex-col gap-3 overflow-y-auto opacity-100 transition-opacity duration-500 starting:opacity-0 short:max-h-[70vh]">
      <h2 className="text-[1.19rem] font-bold">{ending ? <span className={cn("mr-2.5", TONE[ending.tone])}>{ending.label}.</span> : null}How it stands now</h2>
      <ul>{tale.now.map((one) => <Member key={one.unitId} {...props} one={one} />)}</ul>
      {props.isNew ? <p className="max-w-[64ch] leading-[1.5] text-[#cbd5e1]">This is Earth in 2427, dead and acid, and the robots try to make it live again. Each one is driven by somebody’s own AI: it decides for itself where to go, whom to help and whom to leave. What is lost here stays lost.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {next ? <Button variant="primary" className="max-w-full whitespace-normal!" onClick={() => { props.onNext(next); }}>Next: {next.title}</Button> : null}
        <Button variant={next ? "default" : "primary"} onClick={props.onClose}>See them live</Button>
        <Button onClick={props.onAgain}>Watch again</Button>
        <Button onClick={props.onShare}>Share</Button>
        <Button onClick={props.onJoin}>Send your own</Button>
      </div>
    </div>
  );
}
