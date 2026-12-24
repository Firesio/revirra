import type { ReactElement } from "react";
import { Button, type ButtonProps } from "../../ui/button.tsx";
import type { UnitView } from "../types.js";
import { Icon } from "./Icon.js";
import type { Follows } from "./use-follows.js";

/** Kept in this browser alone, so nobody has to sign in for it. */
export function FollowButton(props: { readonly follows: Pick<Follows, "has" | "toggle">; readonly unit: Pick<UnitView, "unitId" | "callsign">; readonly size?: ButtonProps["size"] }): ReactElement {
  const { follows, unit } = props;
  const isFollowed = follows.has(unit.unitId);
  return (
    <Button variant={isFollowed ? "active" : "default"} {...(props.size ? { size: props.size } : {})} aria-pressed={isFollowed} aria-label={`Follow ${unit.callsign}`} title="When you come back, you are told what became of it. No account needed." onClick={() => { follows.toggle(unit); }}>
      <Icon name="eye" size={14} />{isFollowed ? "Following" : "Follow"}
    </Button>
  );
}
