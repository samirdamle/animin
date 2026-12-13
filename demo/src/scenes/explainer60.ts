// Act 5 — The 60-second explainer: "how Animin works" (demo spec §4.5).
//
// Five chapters pinned by `at` offsets (0 / 10,000 / 25,000 / 40,000 /
// 52,000); the total is computed, never declared — 60,000 ms exactly.
// Every step carries an explicit duration: the player's degraded-total
// helper (player.ts) needs exact per-step durations, and a step without
// one would make its degraded total a guess.
//
// Two judgement calls, flagged in the PR body:
// 1. Chapter 3's "sample element loops float" cannot be literal — an
//    infinite step makes totalDuration Infinity and breaks the player
//    math. The float is bounded to 4 iterations (12 s) inside the 15 s
//    chapter: it still loops, but the timeline stays finite.
// 2. The spec's table names one arrow ("draw-in on the arrow path");
//    the diagram has two. The second arrow draws at the start of
//    chapter 3, so the Browser node's arrival is connected.
// The closing beat: the badge pulse carries a delay (5,500 ms) that
// lands its end at exactly 60,000 ms.
//
// 3. Every caption fade Exit carries `fill: "forwards"` (demo spec
//    §4.3): with the default `both` fill a fade Exit's from-state
//    (opacity 1) applies backwards during its delay and wins the
//    composite, so captions yet to fade out read visible before their
//    turn. With `forwards` the fade Exit contributes nothing before it
//    runs and exactly one caption is visible at a time.
// 4. Chapter 5 fades caption 5 out before the payoff fades up — the
//    payoff replaces it (same words, larger type), so the two must
//    never share the stage. The badge delay drops 5,900 → 5,500 ms
//    to keep the total at exactly 60,000 ms.
// 5. Chapter 4's assemble expansion is split in two inside one nested
//    parallel sequence (demo spec §4.5): the five already-shown
//    children fade up with `fill: "forwards"` (stagger 80, offsets
//    0–320) and the dots fade up with the default fill at offset 400.
//    Without the split, the expansion's backwards fill (opacity 0,
//    delay 40 s) masks the completed chapters 1–3 and the stage stays
//    blank until 0:40. Same stagger slots, same 1,000 ms total.

import type { TimelineJson } from "./helpers";
import { parallelSteps, staggerSteps } from "./helpers";

/** The five chapters (demo spec §4.5): name + start time in ms. */
export const EXPLAINER60_CHAPTERS: { name: string; at: number }[] = [
  { name: "The config", at: 0 },
  { name: "The compiler", at: 10000 },
  { name: "The browser moves", at: 25000 },
  { name: "The diagram builds", at: 40000 },
  { name: "The payoff", at: 52000 },
];

/** The 60-second timeline. Total computed = 60,000 ms. */
export const EXPLAINER60_TIMELINE: TimelineJson = {
  mode: "serial",
  steps: [
    // Chapter 1 — The config (0–10 s).
    { target: "#e60-config", config: { preset: "fade", direction: "top", duration: 600 }, at: 0 },
    { target: "#e60-cap-1", config: { preset: "fade", direction: "top", duration: 600 } },
    // Chapter 2 — The compiler (10–25 s).
    { target: "#e60-arrow", config: { preset: "draw-in", duration: 1500 }, at: 10000 },
    // Assemble expansion (see scenes/helpers.ts): the three compiler
    // labels fade up, staggered 80 ms — what assemble does.
    { config: staggerSteps("#e60-compiler-labels text", 3, { preset: "fade", direction: "top", duration: 600 }, 80) },
    { target: "#e60-cap-1", config: { preset: "fade", mode: "out", duration: 400, fill: "forwards" } },
    { target: "#e60-cap-2", config: { preset: "fade", direction: "top", duration: 600 } },
    // Chapter 3 — The browser moves (25–40 s).
    { target: "#e60-arrow-2", config: { preset: "draw-in", duration: 1200 }, at: 25000 },
    { target: "#e60-browser", config: { preset: "zoom", duration: 600 } },
    { target: "#e60-sample", config: { preset: "float", duration: 3000, iterations: 4 } },
    { target: "#e60-cap-2", config: { preset: "fade", mode: "out", duration: 400, fill: "forwards" } },
    { target: "#e60-cap-3", config: { preset: "fade", direction: "top", duration: 600 } },
    // Chapter 4 — The diagram builds (40–52 s).
    // Assemble expansion (see scenes/helpers.ts), split in two — see
    // the module header (judgement call 5): the five already-shown
    // children fade up with `fill: "forwards"` so their completed
    // chapters 1–3 states show through until 0:40, and the dots fade
    // up with the default fill at offset 400 (they have no earlier
    // animation, so only a backwards fill hides them before their
    // turn). Same stagger slots, same 1,000 ms total.
    {
      config: {
        mode: "parallel",
        steps: [
          {
            config: parallelSteps(
              ["#e60-config", "#e60-compiler-labels", "#e60-arrow", "#e60-arrow-2", "#e60-browser"],
              { preset: "fade", direction: "top", duration: 600, fill: "forwards" },
              80,
            ),
          },
          { target: "#e60-dots", config: { preset: "fade", direction: "top", duration: 600 }, at: 400 },
        ],
      },
      at: 40000,
    },
    { target: "#e60-cap-3", config: { preset: "fade", mode: "out", duration: 400, fill: "forwards" } },
    { target: "#e60-cap-4", config: { preset: "fade", direction: "top", duration: 600 } },
    // Chapter 5 — The payoff (52–60 s).
    { target: "#e60-cap-4", config: { preset: "fade", mode: "out", duration: 400, fill: "forwards" }, at: 52000 },
    { target: "#e60-cap-5", config: { preset: "fade", direction: "top", duration: 600 } },
    { target: "#e60-cap-5", config: { preset: "fade", mode: "out", duration: 400, fill: "forwards" } },
    { target: "#e60-payoff", config: { preset: "fade", direction: "top", duration: 600 } },
    // Closing beat: delay lands the pulse's end at exactly 60,000 ms.
    { target: "#e60-badge", config: { preset: "pulse", duration: 500, iterations: 1, delay: 5500 } },
  ],
};
