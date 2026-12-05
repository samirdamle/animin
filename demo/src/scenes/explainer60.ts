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
// The closing beat: the badge pulse carries a delay (5,900 ms) that
// lands its end at exactly 60,000 ms.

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
    { target: "#e60-config", config: { preset: "fade-up", duration: 600 }, at: 0 },
    { target: "#e60-cap-1", config: { preset: "fade-up", duration: 600 } },
    // Chapter 2 — The compiler (10–25 s).
    { target: "#e60-arrow", config: { preset: "draw-in", duration: 1500 }, at: 10000 },
    // Assemble expansion (see scenes/helpers.ts): the three compiler
    // labels fade up, staggered 80 ms — what assemble does.
    { config: staggerSteps("#e60-compiler-labels text", 3, { preset: "fade-up", duration: 600 }, 80) },
    { target: "#e60-cap-1", config: { preset: "fade-out", mode: "out", duration: 400 } },
    { target: "#e60-cap-2", config: { preset: "fade-up", duration: 600 } },
    // Chapter 3 — The browser moves (25–40 s).
    { target: "#e60-arrow-2", config: { preset: "draw-in", duration: 1200 }, at: 25000 },
    { target: "#e60-browser", config: { preset: "zoom-in", duration: 600 } },
    { target: "#e60-sample", config: { preset: "float", duration: 3000, iterations: 4 } },
    { target: "#e60-cap-2", config: { preset: "fade-out", mode: "out", duration: 400 } },
    { target: "#e60-cap-3", config: { preset: "fade-up", duration: 600 } },
    // Chapter 4 — The diagram builds (40–52 s).
    // Assemble expansion (see scenes/helpers.ts): the diagram's six
    // children fade up, staggered 80 ms — what assemble does.
    {
      config: parallelSteps(
        ["#e60-config", "#e60-compiler-labels", "#e60-arrow", "#e60-arrow-2", "#e60-browser", "#e60-dots"],
        { preset: "fade-up", duration: 600 },
        80,
      ),
      at: 40000,
    },
    { target: "#e60-cap-3", config: { preset: "fade-out", mode: "out", duration: 400 } },
    { target: "#e60-cap-4", config: { preset: "fade-up", duration: 600 } },
    // Chapter 5 — The payoff (52–60 s).
    { target: "#e60-cap-4", config: { preset: "fade-out", mode: "out", duration: 400 }, at: 52000 },
    { target: "#e60-cap-5", config: { preset: "fade-up", duration: 600 } },
    { target: "#e60-payoff", config: { preset: "fade-up", duration: 600 } },
    // Closing beat: delay lands the pulse's end at exactly 60,000 ms.
    { target: "#e60-badge", config: { preset: "pulse", duration: 500, iterations: 1, delay: 5900 } },
  ],
};
