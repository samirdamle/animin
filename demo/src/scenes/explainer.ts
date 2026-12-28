// Scene C — Explainer: "draw the diagram" (demo spec §4.3).
//
// The Confusion Matrix: grid lines draw in, labels assemble, captions
// cross-fade in step with cell pulses. The timeline is built paused at
// load — the visitor presses Play; Pause freezes it; Restart cancels,
// rebuilds (re-reading the motion toggle), and plays from the top.
//
// Cross-fade (demo spec §4.3): each caption's directional fade is followed
// by its fade Exit (`fade Exit`, mode "out", 400 ms, `fill: "forwards"`),
// so one caption is visible at a time. The `fill: "forwards"` is
// load-bearing: with the default `both` fill a fade Exit's from-state
// (opacity 1) applies backwards during its delay, and the
// later-created animation wins the composite — so at rest captions
// 1–5 all read visible. With `forwards` the fade Exit contributes
// nothing before it runs and the directional fade's backwards fill (opacity 0)
// holds each caption hidden until its turn. The pulse for a cell
// comes before its caption (the JSON's order): the box highlights,
// then the caption explains it.
//
// Resting state (spec §4.3): the wire function builds the paused
// timeline and then finishes the starting-frame animations (the 3
// grid draw-ins, the 8 label directional fades, caption 1's directional fade — the
// first 12 animations in schedule order), so at rest the stage shows
// the completed diagram and caption 1 instead of a blank stage with
// stacked captions. Play on a fresh timeline restarts them via
// `Timeline.restart()` (library §9.2, #66) — `play()` resumes and
// skips finished steps, so the diagram redraws from the top only
// through `restart()`. Restart rebuilds and re-applies the same
// finish.

import { sequence, type Timeline } from "@samirdamle/animin";
import { showConfig } from "../chrome";
import {
  applyMotionToSteps,
  parallelSteps,
  staggerSteps,
  type TimelineJson,
} from "./helpers";

/** Confusion Matrix timeline (demo spec §4.3). Total computed 10,200 ms.
 *  The labels step is the assemble expansion (see scenes/helpers.ts):
 *  `assemble` cannot be a sequence step, so the directional fade stagger over
 *  the eight label groups is spelled out — same effect, same timing
 *  (7 × 80 + 600 = 1,160 ms). */
export const CM_TIMELINE: TimelineJson = {
  mode: "serial",
  steps: [
    {
      config: staggerSteps(
        "#cm-grid path",
        3,
        { preset: "draw-in", duration: 1200 },
        120,
      ),
    },
    {
      config: parallelSteps(
        [
          "#cm-label-col-yes",
          "#cm-label-col-no",
          "#cm-label-row-yes",
          "#cm-label-row-no",
          "#cm-cell-tp",
          "#cm-cell-fn",
          "#cm-cell-fp",
          "#cm-cell-tn",
        ],
        { preset: "fade", direction: "top", duration: 600 },
        80,
      ),
    },
    { target: "#cm-cap-1", config: { preset: "fade", direction: "top", duration: 600 } },
    { target: "#cm-cell-tp", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-1",
      config: { preset: "fade", mode: "exit", duration: 400, fill: "forwards" },
    },
    { target: "#cm-cap-2", config: { preset: "fade", direction: "top", duration: 600 } },
    { target: "#cm-cell-fn", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-2",
      config: { preset: "fade", mode: "exit", duration: 400, fill: "forwards" },
    },
    { target: "#cm-cap-3", config: { preset: "fade", direction: "top", duration: 600 } },
    { target: "#cm-cell-fp", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-3",
      config: { preset: "fade", mode: "exit", duration: 400, fill: "forwards" },
    },
    { target: "#cm-cap-4", config: { preset: "fade", direction: "top", duration: 600 } },
    { target: "#cm-cell-tn", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-4",
      config: { preset: "fade", mode: "exit", duration: 400, fill: "forwards" },
    },
    { target: "#cm-cap-5", config: { preset: "fade", direction: "top", duration: 600 } },
    {
      target: "#cm-cap-5",
      config: { preset: "fade", mode: "exit", duration: 400, fill: "forwards" },
    },
    { target: "#cm-cap-6", config: { preset: "fade", direction: "top", duration: 600 } },
  ],
};

// Starting frame (demo spec §4.3): the first 12 animations in
// schedule order — 3 grid draw-ins, 8 label directional fades, caption 1's
// directional fade. The count is pinned by the timeline's step structure in
// tests, so reordering the timeline fails loudly instead of
// silently finishing the wrong animations.
const STARTING_FRAME_ANIMS = 12;

export function wireExplainer(root: ParentNode = document): void {
  showConfig("#cm-config", CM_TIMELINE);

  // Built paused (no trigger) — the visitor presses Play. The build
  // finishes the starting frame (see the module header), so the stage
  // shows the completed diagram and caption 1 at rest.
  let tl: Timeline | null = null;
  let fresh = false; // the timeline was just built: its opening is finished (#66)
  const build = (): Timeline => {
    const timeline = sequence(applyMotionToSteps(CM_TIMELINE.steps), {
      mode: CM_TIMELINE.mode,
    });
    timeline.animations
      .slice(0, STARTING_FRAME_ANIMS)
      .forEach((a) => a.finish());
    fresh = true;
    return timeline;
  };
  tl = build();

  // Play on a fresh timeline restarts the opening from the top; Play
  // after a pause resumes from the pause point (#66).
  root.querySelector("#cm-play")?.addEventListener("click", () => {
    if (fresh) {
      tl?.restart();
      fresh = false;
    } else {
      tl?.play();
    }
  });
  root.querySelector("#cm-pause")?.addEventListener("click", () => tl?.pause());
  root.querySelector("#cm-restart")?.addEventListener("click", () => {
    tl?.cancel();
    tl = build();
    tl.restart();
    fresh = false;
  });
}
