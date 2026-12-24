/** A story in place of everything else around the map. */

import type { ReactElement } from "react";
import { nextTale } from "../tale.js";
import type { TaleView } from "../types.js";
import type { Stage } from "./Hud.js";
import { shareTale } from "./share.js";
import { StoryPlayer } from "./StoryPlayer.js";

const NO_TALES: readonly TaleView[] = [];

export function StoryStage(props: Stage): ReactElement {
  const { data, ui, story, moves } = props;
  const { units, tales = NO_TALES } = data.live.world;
  const { tale } = story;
  const isAtEnd = tale !== null && story.at >= tale.told.length;
  /** Whoever came to the end has read what this is. */
  const leave = (): void => { if (isAtEnd) ui.closeIntro(); };
  return (
    <StoryPlayer
      play={story} isCovered={ui.shareCard !== null || ui.joinTab !== null} isStill={ui.settings.reducedMotion} isNew={ui.showIntro}
      units={units} follows={props.follows} ownedIds={props.ownedIds} next={nextTale(tales, story.seen, story.id ?? "")}
      onNext={(next) => { ui.openStory(next.id, true); }} onShare={() => { if (tale) shareTale(ui.setShareCard, tale); }}
      onShowUnit={(unitId) => { leave(); moves.showUnit(unitId); }} onJoin={() => { leave(); props.onConnect("deploy"); }} onClose={() => { leave(); ui.closeStory(); }}
    />
  );
}
