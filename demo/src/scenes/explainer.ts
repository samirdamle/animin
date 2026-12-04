// Scene C — Explainer: "draw the diagram" (demo spec §4.3).
//
// The Confusion Matrix: grid lines draw in, labels assemble, captions
// cross-fade in step with cell pulses. The timeline is built paused at
// load — the visitor presses Play; Pause freezes it; Restart cancels,
// rebuilds (re-reading the motion toggle), and plays from the top.
//
// Cross-fade (spec §4.3 prose, not in the JSON): each caption's fade-up
// is preceded by the previous caption's fade-out (`fade-out`, mode
// "out", 400 ms), so one caption is visible at a time. The pulse for a
// cell comes before its caption (the JSON's order): the box highlights,
// then the caption explains it.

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
 *  `assemble` cannot be a sequence step, so the fade-up stagger over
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
        { preset: "fade-up", duration: 600 },
        80,
      ),
    },
    { target: "#cm-cap-1", config: { preset: "fade-up", duration: 600 } },
    { target: "#cm-cell-tp", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-1",
      config: { preset: "fade-out", mode: "out", duration: 400 },
    },
    { target: "#cm-cap-2", config: { preset: "fade-up", duration: 600 } },
    { target: "#cm-cell-fn", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-2",
      config: { preset: "fade-out", mode: "out", duration: 400 },
    },
    { target: "#cm-cap-3", config: { preset: "fade-up", duration: 600 } },
    { target: "#cm-cell-fp", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-3",
      config: { preset: "fade-out", mode: "out", duration: 400 },
    },
    { target: "#cm-cap-4", config: { preset: "fade-up", duration: 600 } },
    { target: "#cm-cell-tn", config: { preset: "pulse", duration: 500 } },
    {
      target: "#cm-cap-4",
      config: { preset: "fade-out", mode: "out", duration: 400 },
    },
    { target: "#cm-cap-5", config: { preset: "fade-up", duration: 600 } },
    {
      target: "#cm-cap-5",
      config: { preset: "fade-out", mode: "out", duration: 400 },
    },
    { target: "#cm-cap-6", config: { preset: "fade-up", duration: 600 } },
  ],
};

export function wireExplainer(root: ParentNode = document): void {
  showConfig("#cm-config", CM_TIMELINE);

  // Built paused (no trigger) — the visitor presses Play. The leaf
  // animations hold their from-states (fill "both"), so the captions
  // start hidden and the grid starts undrawn.
  let tl: Timeline | null = null;
  const build = (): Timeline =>
    sequence(applyMotionToSteps(CM_TIMELINE.steps), {
      mode: CM_TIMELINE.mode,
    });
  tl = build();

  root.querySelector("#cm-play")?.addEventListener("click", () => tl?.play());
  root.querySelector("#cm-pause")?.addEventListener("click", () => tl?.pause());
  root.querySelector("#cm-restart")?.addEventListener("click", () => {
    tl?.cancel();
    tl = build();
    tl.play();
  });
}
