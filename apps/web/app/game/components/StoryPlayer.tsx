/** One story of the world, played over the map: the camera goes from scene to scene, the words are the robots' own. */

import { useEffect, useRef, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { sceneTimes } from "../tale.js";
import type { TaleDetail, TaleView } from "../types.js";
import { displayFace } from "./home-look.js";
import { Icon } from "./Icon.js";
import { StoryEnd, type StoryEndProps } from "./StoryEnd.js";
import { StoryScene } from "./StoryScene.js";
import type { StoryPlay } from "./use-story.js";

export interface StoryPlayerProps extends Omit<StoryEndProps, "tale" | "onAgain"> {
  readonly play: StoryPlay;
  /** Something lies on top, such as the dialog for sharing: the story waits. */
  readonly isCovered: boolean;
  readonly isStill: boolean;
}

interface Keys {
  readonly onToggle: () => void;
  readonly onStep: (by: number) => void;
  readonly onClose: () => void;
}

/** Taken before the map gets them. A dialog on top keeps its own keys, and a focused button its space bar. */
function useStoryKeys(isCovered: boolean, keys: Keys): void {
  const latest = useRef(keys); latest.current = keys;
  useEffect(() => {
    if (isCovered) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { onToggle, onStep, onClose } = latest.current;
      const onButton = e.target instanceof HTMLButtonElement;
      if (e.key === " " && !onButton) onToggle();
      else if (e.key === "ArrowRight") onStep(1);
      else if (e.key === "ArrowLeft") onStep(-1);
      else if (e.key === "Escape") onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); };
  }, [isCovered]);
}

/** One bar for each scene. The running one fills while its scene stays, and its end brings the next. */
function Progress(props: { readonly times: readonly number[]; readonly at: number; readonly isRunning: boolean; readonly isStill: boolean; readonly onGo: (at: number) => void }): ReactElement {
  const { times, at } = props;
  return (
    <div className="flex gap-1.5" role="group" aria-label="Scenes">
      {times.map((ms, i) => (
        <button key={`${String(i)}:${String(i === at)}`} type="button" className="group h-6 min-w-0 flex-1 cursor-pointer" aria-label={`Scene ${String(i + 1)} of ${String(times.length)}`} aria-current={i === at ? "step" : undefined} onClick={() => { props.onGo(i); }}>
          <span className="block h-1 overflow-hidden rounded-full bg-white/25 group-hover:bg-white/45">
            {i > at ? null : <span className="block size-full origin-left bg-ink" style={i === at && !props.isStill ? { animation: `story-fill ${String(ms)}ms linear both`, animationPlayState: props.isRunning ? "running" : "paused" } : undefined} onAnimationEnd={() => { props.onGo(i + 1); }} />}
          </span>
        </button>
      ))}
    </div>
  );
}

function Head(props: { readonly tale: TaleDetail; readonly children: ReactElement; readonly onShare: () => void; readonly onClose: () => void }): ReactElement {
  const { tale } = props;
  return (
    <header className="bg-linear-to-b from-bg/95 via-bg/75 to-transparent px-6 pt-3 pb-12 phone:px-3.5 phone:pt-2 phone:pb-8 short:pb-3">
      <div className="mx-auto max-w-[1100px] *:pointer-events-auto">
        {props.children}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className={cn("text-[clamp(1.25rem,2.6vw,2rem)] leading-[1.15] font-bold text-balance wrap-anywhere", displayFace(tale.title))}>{tale.title}</h1>
            <p className="mt-1 text-f14 text-pretty text-[#cbd5e1] short:hidden">This really happened. Every robot here is driven by somebody’s own AI, and nobody wrote its lines.</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button aria-label="Share this story" onClick={props.onShare}><Icon name="share" size={14} /><span className="phone:hidden">Share</span></Button>
            <Button aria-label="To the map" onClick={props.onClose}><Icon name="earth" size={14} /><span className="phone:hidden">To the map</span></Button>
          </div>
        </div>
      </div>
    </header>
  );
}

function Controls(props: { readonly at: number; readonly isPaused: boolean; readonly isStill: boolean; readonly keys: Keys }): ReactElement {
  const { at, isPaused, isStill, keys } = props;
  return (
    <div className="flex items-center gap-1.5">
      <Button disabled={at === 0} onClick={() => { keys.onStep(-1); }}>Back</Button>
      {isStill ? null : <Button size="icon" aria-label={isPaused ? "Play" : "Pause"} title={isPaused ? "Play (space)" : "Pause (space)"} onClick={keys.onToggle}><Icon name={isPaused ? "play" : "pause"} size={15} /></Button>}
      <Button variant={isStill || isPaused ? "primary" : "default"} onClick={() => { keys.onStep(1); }}>Next</Button>
      <span className="ml-2 text-f13 text-muted phone:hidden">The map shows the place as it looks now.</span>
    </div>
  );
}

function Waiting(props: { readonly isGone: boolean; readonly next: TaleView | undefined; readonly onNext: (tale: TaleView) => void; readonly onClose: () => void }): ReactElement {
  const { next } = props;
  return (
    <section aria-label="Story" className="fixed inset-x-3 bottom-3.5 z-30 mx-auto flex max-w-[34rem] flex-col items-start gap-3 rounded-xl border border-edge bg-solid px-4 py-3.5 text-f15 shadow-hud" role="status">
      <p>{props.isGone ? "Nobody remembers this story any more. The world only keeps so many of them." : "Going there…"}</p>
      <div className="flex flex-wrap gap-1.5">
        {props.isGone && next ? <Button variant="primary" onClick={() => { props.onNext(next); }}>Watch another one</Button> : null}
        <Button onClick={props.onClose}>To the map</Button>
      </div>
    </section>
  );
}

export function StoryPlayer(props: StoryPlayerProps): ReactElement {
  const { play, isCovered, isStill, onClose } = props;
  const { tale, at, isPaused, goTo, setPaused } = play;
  const last = tale?.told.length ?? 0;
  const keys: Keys = { onToggle: () => { if (at < last) setPaused(!isPaused); }, onStep: (by) => { goTo(Math.min(last, at + by)); }, onClose };
  useStoryKeys(isCovered, keys);
  if (!tale) return <Waiting isGone={play.isGone} next={props.next} onNext={props.onNext} onClose={onClose} />;
  const scene = tale.told[at];
  return (
    <section aria-label={`Story: ${tale.title}`} className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      <Head tale={tale} onShare={props.onShare} onClose={onClose}>
        <Progress times={sceneTimes(tale.told)} at={at} isRunning={!isPaused && !isCovered} isStill={isStill} onGo={goTo} />
      </Head>
      <div className="bg-linear-to-t from-bg via-bg/85 to-transparent px-6 pt-16 pb-6 phone:px-3.5 phone:pt-10 phone:pb-[calc(12px+env(safe-area-inset-bottom))] short:pt-4 short:pb-2">
        <div className="mx-auto max-w-[1100px]"><div className="pointer-events-auto flex max-w-[820px] flex-col gap-4 phone:gap-3">
          {scene ? <><StoryScene key={scene.id} scene={scene} cast={tale.cast} /><Controls at={at} isPaused={isPaused} isStill={isStill} keys={keys} /></> : <StoryEnd {...props} tale={tale} onAgain={() => { goTo(0); }} />}
        </div></div>
      </div>
    </section>
  );
}
