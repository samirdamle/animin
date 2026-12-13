// Act 1 hero + Scene A website hero (demo spec §3.1, §4.1).
//
// Both are the same shape — a hero arriving in staggered steps — so
// they share this module and the stagger helper. The timelines are
// exported as data: the "View config" block shows exactly what runs.
//
// Stagger note (see scenes/helpers.ts): stagger is sequence-level
// (library §3.3) — the spec writes it on a nested parallel sequence,
// so each staggered group is a nested parallel sequence, one step per
// word/row, `:nth-of-type(n)`. The timing is the spec's: word i starts
// at i × gap.

import {
  animin,
  sequence,
  type AnimationConfig,
  type Timeline,
} from "@samirdamle/animin";
import { motionConfig, showConfig } from "../chrome";
import {
  applyMotionToSteps,
  sequenceOptions,
  staggerSteps,
  type TimelineJson,
} from "./helpers";

/** Act 1 hero timeline (demo spec §3.1). Total computed 4,570 ms.
 *  The entrance follows the visual order: the headline staggers in
 *  first, then the eyebrow (the version, below the title) fades in,
 *  then subcopy, CTAs, card, badge. */
export const HERO_TIMELINE: TimelineJson = {
  mode: "serial",
  trigger: { type: "load" },
  steps: [
    {
      config: staggerSteps(
        "#hero-headline .word",
        5,
        { preset: "fade", direction: "top", duration: 600 },
        80,
      ),
    },
    { target: "#hero-eyebrow", config: { preset: "fade", duration: 500 } },
    {
      target: "#hero-subcopy",
      config: { preset: "fade", direction: "top", duration: 600, delay: 100 },
    },
    {
      target: "#hero-ctas",
      config: { preset: "fade", direction: "top", duration: 600, delay: 150 },
    },
    {
      target: "#hero-card",
      config: { preset: "zoom", duration: 600, delay: 200 },
    },
    {
      target: "#hero-badge",
      config: { preset: "pulse", duration: 500, iterations: 1, delay: 400 },
    },
  ],
};

/** The ken-burns image is deliberately NOT a step (demo spec §3.1): a
 *  5 s serial step would delay the badge pulse 5 s. It runs as its
 *  own parallel load-triggered animation — and the hero's shown config
 *  lists it alongside the timeline as the parallel animation it is
 *  (spec §3.1), so the effect appears in the code the visitor reads.
 *  The `alternate` direction and infinite iterations are the preset's
 *  defaults (library §8.4) and are not spelled out. The demo runs it
 *  faster and deeper than the preset default (5 s, scale 1.3 — #73:
 *  the 12 s / 1.15 default is too slow and subtle to read as a zoom);
 *  the preset default itself is unchanged. */
export const HERO_IMAGE_CONFIG: AnimationConfig = {
  preset: "ken-burns",
  duration: 5000,
  scale: 1.3,
};

/** What the hero's "View config" block shows: the timeline plus the
 *  parallel ken-burns animation on the image (spec §3.1). */
export const HERO_SHOWN_CONFIG = {
  timeline: HERO_TIMELINE,
  parallel: [{ target: "#hero-image", config: HERO_IMAGE_CONFIG }],
};

/** Scene A timeline (demo spec §4.1). Total computed 10,250 ms.
 *  The trigger is a demo-wiring decision the spec leaves unspecified:
 *  the scene plays when scrolled into view (in-view, once), rather
 *  than on load — on load it would be below the fold and already over.
 *  Unlike the Act 1 hero, the ken-burns IS the final serial step here
 *  (§4.1): it is last, so it holds nothing up. */
export const SCENE_A_TIMELINE: TimelineJson = {
  mode: "serial",
  trigger: { type: "in-view", threshold: 0.2, once: true },
  steps: [
    { target: "#scene-hero .eyebrow", config: { preset: "fade", duration: 500 } },
    {
      config: staggerSteps(
        "#scene-hero .headline .word",
        7,
        { preset: "fade", direction: "top", duration: 600 },
        70,
      ),
    },
    {
      target: "#scene-hero .subcopy",
      config: { preset: "fade", direction: "top", duration: 600, delay: 100 },
    },
    {
      target: "#scene-hero .ctas",
      config: { preset: "fade", direction: "top", duration: 600, delay: 150 },
    },
    {
      target: "#scene-hero .card",
      config: { preset: "zoom", duration: 600, delay: 200 },
    },
    {
      config: staggerSteps(
        "#scene-hero .card .row",
        3,
        { preset: "fade", direction: "top", duration: 500 },
        90,
        2,
      ),
    },
    {
      target: "#scene-hero .badge",
      config: { preset: "pulse", duration: 500, iterations: 1, delay: 300 },
    },
    {
      target: "#scene-hero .image",
      config: { preset: "ken-burns", duration: 5000, scale: 1.3 },
    },
  ],
};

export function wireHero(root: ParentNode = document): void {
  // Act 1 — plays on load; Replay rebuilds and plays again.
  showConfig("#hero-config", HERO_SHOWN_CONFIG);
  let heroTl: Timeline | null = null;
  let heroKb: Animation | null = null;
  const playHero = (): void => {
    heroTl?.cancel();
    heroKb?.cancel();
    heroTl = sequence(
      applyMotionToSteps(HERO_TIMELINE.steps),
      sequenceOptions(HERO_TIMELINE),
    );
    // The load trigger auto-plays at construction.
    heroKb = animin("#hero-image", {
      ...HERO_IMAGE_CONFIG,
      ...motionConfig(),
    });
  };
  playHero();
  root
    .querySelector("#hero-replay")
    ?.addEventListener("click", playHero);

  // Scene A — plays once when scrolled into view; Replay rebuilds
  // without the trigger and plays directly.
  showConfig("#scene-hero-config", SCENE_A_TIMELINE);
  let sceneTl: Timeline | null = null;
  const playScene = (withTrigger: boolean): void => {
    sceneTl?.cancel();
    sceneTl = sequence(
      applyMotionToSteps(SCENE_A_TIMELINE.steps),
      sequenceOptions(SCENE_A_TIMELINE, withTrigger),
    );
    if (!withTrigger) sceneTl.play();
  };
  playScene(true);
  root
    .querySelector("#scene-hero-replay")
    ?.addEventListener("click", () => playScene(false));
}
