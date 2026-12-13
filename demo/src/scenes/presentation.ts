// Scene B — Presentation: "build the slide" (demo spec §4.2).
//
// A three-screen mini-deck in a 16:9 frame. One serial sequence per
// screen; the visitor's click / arrow key / Next button is the player
// (each screen's steps carry `trigger: { type: "manual" }`). Going back
// replays the previous screen's entrance (cancel + replay).
//
// Wipe-in deviation (flagged in the PR body): the spec's JSON lists the
// `wipe` on `#deck-s3` as the LAST step of screen 3, but the prose
// calls it "the screen transition itself (the closing screen wipes in
// over screen 2)" — a transition happens at the START of the screen's
// arrival. As the last step it would sweep over content that already
// played. It runs FIRST here; the shown config lists it first.

import { sequence, type Timeline } from "@samirdamle/animin";
import { showConfig } from "../chrome";
import {
  applyMotionToSteps,
  staggerSteps,
  type TimelineJson,
} from "./helpers";

/** One serial sequence per screen (demo spec §4.2). */
export const DECK_TIMELINES: {
  screen1: TimelineJson;
  screen2: TimelineJson;
  screen3: TimelineJson;
} = {
  screen1: {
    mode: "serial",
    trigger: { type: "manual" },
    steps: [
      {
        target: "#deck-s1 .eyebrow",
        config: { preset: "fade", duration: 500 },
      },
      {
        target: "#deck-s1 .headline",
        config: { preset: "fade", direction: "top", duration: 600 },
      },
      {
        target: "#deck-s1 .subcopy",
        config: { preset: "fade", direction: "top", duration: 600, delay: 120 },
      },
    ],
  },
  screen2: {
    mode: "serial",
    trigger: { type: "manual" },
    steps: [
      {
        config: staggerSteps(
          "#deck-s2 .panel",
          3,
          { preset: "fade", direction: "top", duration: 600 },
          150,
        ),
      },
    ],
  },
  screen3: {
    mode: "serial",
    trigger: { type: "manual" },
    steps: [
      // The transition first — see the module header.
      {
        target: "#deck-s3",
        config: { preset: "wipe", duration: 500 },
      },
      {
        target: "#deck-s3 .bignum",
        config: { preset: "zoom", duration: 600 },
      },
      {
        target: "#deck-s3 .bignum",
        config: { preset: "heartbeat", duration: 700, delay: 100 },
      },
      {
        target: "#deck-s3 .headline",
        config: { preset: "fade", direction: "top", duration: 600 },
      },
      {
        target: "#deck-s3 .subcopy",
        config: { preset: "fade", direction: "top", duration: 600, delay: 120 },
      },
    ],
  },
};

export function wireDeck(root: ParentNode = document): void {
  const deck = root.querySelector<HTMLElement>("#deck");
  const screens = [1, 2, 3].map((n) =>
    root.querySelector<HTMLElement>(`#deck-s${n}`),
  );
  const indicator = root.querySelector<HTMLElement>("#deck-indicator");
  const next = root.querySelector<HTMLButtonElement>("#deck-next");
  const prev = root.querySelector<HTMLButtonElement>("#deck-prev");
  if (!deck || screens.some((s) => s === null) || !indicator) return;

  showConfig("#deck-config", DECK_TIMELINES);

  const timelineList = [
    DECK_TIMELINES.screen1,
    DECK_TIMELINES.screen2,
    DECK_TIMELINES.screen3,
  ];
  const build = (timeline: TimelineJson): Timeline =>
    sequence(applyMotionToSteps(timeline.steps), {
      mode: timeline.mode,
      trigger: timeline.trigger,
    });
  const timelines: Timeline[] = timelineList.map(build);

  let current = 0;
  const showScreen = (index: number): void => {
    current = Math.max(0, Math.min(2, index));
    screens.forEach((screen, i) => {
      if (screen) screen.hidden = i !== current;
    });
    indicator.textContent = `${current + 1} / 3`;
    for (const tl of timelines) tl.cancel();
    timelines[current]?.play();
  };

  next?.addEventListener("click", () => showScreen(current + 1));
  prev?.addEventListener("click", () => showScreen(current - 1));
  // Clicking a screen advances; the buttons are outside .deck-screen,
  // so a button click never double-advances.
  for (const screen of screens) {
    screen?.addEventListener("click", () => showScreen(current + 1));
  }
  deck.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === " ") {
      event.preventDefault();
      showScreen(current + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      showScreen(current - 1);
    }
  });
  root
    .querySelector("#deck-replay")
    ?.addEventListener("click", () => {
      // Replay rebuilds the timelines (re-reading the motion toggle)
      // and restarts the deck from screen 1.
      for (let i = 0; i < timelines.length; i++) {
        timelines[i]?.cancel();
        timelines[i] = build(timelineList[i] as TimelineJson);
      }
      showScreen(0);
    });

  showScreen(0);
}
