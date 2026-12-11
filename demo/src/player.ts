// Act 5 — Timeline player (demo spec §4.5, §6.3).
//
// Play / pause / restart wired to the Timeline; progress from elapsed
// wall-clock time against the timeline's total (never from a single
// animation's currentTime — in a serial sequence that measures only the
// current step). Chapter markers seek by finish-then-play: finish all
// steps before the chapter, then play a suffix timeline from it.
//
// Degraded progress (PR #35 note): `totalDuration` does NOT reflect
// reduced-motion degradation — the validator is pure and never reads
// matchMedia — so the player computes the degraded total at runtime
// as `totalDuration(degraded(config, mode))` (demo/src/timing.ts,
// the single source for demo timing rules): per step, "instant" is
// 0 + delay and "auto"/"opacity" is min(duration, 200) with
// iterations forced to 1 (the compiler's §12 rules, verbatim). The
// delay survives in both modes — the compiler never touches it.

import {
  sequence,
  type Step,
  type Timeline,
} from "@samirdamle/animin";
import { degraded, totalDuration } from "./timing";
import { effectiveDegradation, showConfig } from "./chrome";
import { applyMotionToSteps } from "./scenes/helpers";
import {
  EXPLAINER60_CHAPTERS,
  EXPLAINER60_TIMELINE,
} from "./scenes/explainer60";

/** A time value (number ms, "600ms", "1.5s") -> ms. */
export function parseTimeMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const ms = /^(\d+(?:\.\d+)?)ms$/.exec(value);
    if (ms) return Number(ms[1]);
    const s = /^(\d+(?:\.\d+)?)s$/.exec(value);
    if (s) return Number(s[1]) * 1000;
    if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  }
  return null;
}

/** mm:ss for the readout. */
export function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

/** The effective total right now: degraded when degradation is in force. */
export function effectiveTotal(): number {
  const mode = effectiveDegradation();
  return mode === null
    ? totalDuration(EXPLAINER60_TIMELINE)
    : totalDuration(degraded(EXPLAINER60_TIMELINE, mode));
}

// Resting state (demo spec §4.5, §6.3): the build finishes the
// starting-frame animations (the Config node + caption 1 — the first
// 2 animations in schedule order), so at rest the stage shows the
// opening frame instead of a blank stage. A freshly built timeline
// is played with `restart()` (library §9.2, #66): `play()` resumes
// and skips finished steps, so only `restart()` replays the opening
// from the top. The finish is applied on every build (initial,
// restart, seek suffix): a suffix timeline's first steps are its
// chapter's opening, and the `restart()` that follows the build
// replays them immediately, in the same task, so nothing paints in
// between. Play after a pause uses `play()` and resumes — finished
// chapters stay finished.
const STARTING_FRAME_ANIMS = 2;

export function wirePlayer(root: ParentNode = document): void {
  const player = root.querySelector<HTMLElement>("#explainer-player");
  const playBtn = root.querySelector<HTMLButtonElement>("#player-play");
  const pauseBtn = root.querySelector<HTMLButtonElement>("#player-pause");
  const restartBtn = root.querySelector<HTMLButtonElement>("#player-restart");
  const fill = root.querySelector<HTMLElement>("#player-fill");
  const timeEl = root.querySelector<HTMLElement>("#player-time");
  const chaptersEl = root.querySelector<HTMLElement>("#player-chapters");
  if (!player || !playBtn || !pauseBtn || !restartBtn || !fill || !timeEl || !chaptersEl) return;

  showConfig("#explainer-config", EXPLAINER60_TIMELINE);

  // Chapter markers, labelled with the chapter names (§4.5).
  const markers: HTMLButtonElement[] = EXPLAINER60_CHAPTERS.map(
    (chapter, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = chapter.name;
      button.addEventListener("click", () => seekTo(i));
      chaptersEl.appendChild(button);
      return button;
    },
  );

  let tl: Timeline | null = null;
  let finishTl: Timeline | null = null;
  let elapsed = 0; // ms accumulated across pauses
  let startedAt: number | null = null;
  let playing = false;
  let fresh = false; // the timeline was just built: its opening is finished (#66)
  let raf = 0;

  const build = (steps: Step[]): Timeline => {
    const timeline = sequence(applyMotionToSteps(steps), { mode: "serial" });
    timeline.animations
      .slice(0, STARTING_FRAME_ANIMS)
      .forEach((a) => a.finish());
    fresh = true;
    return timeline;
  };

  const update = (now: number): void => {
    const total = effectiveTotal();
    const current = Math.min(
      elapsed + (startedAt !== null ? now - startedAt : 0),
      total,
    );
    fill.style.width = `${total === 0 ? 0 : (current / total) * 100}%`;
    timeEl.textContent = `${formatTime(current)} / ${formatTime(total)}`;
    let active = 0;
    EXPLAINER60_CHAPTERS.forEach((chapter, i) => {
      if (current >= chapter.at) active = i;
    });
    markers.forEach((marker, i) => {
      if (i === active) marker.setAttribute("aria-current", "true");
      else marker.removeAttribute("aria-current");
    });
    if (current >= total) {
      playing = false;
      playBtn.textContent = "Replay";
    }
  };

  const tick = (now: number): void => {
    if (!playing) return;
    update(now);
    if (playing) raf = requestAnimationFrame(tick);
  };

  const play = (): void => {
    if (tl === null) return;
    if (elapsed >= effectiveTotal()) {
      restart();
      return;
    }
    // A freshly built timeline carries its opening finished (resting
    // state) — Play from the top restarts it, so the opening animates
    // in. Any later Play resumes from the pause point (#66).
    if (fresh) {
      tl.restart();
      fresh = false;
    } else {
      tl.play();
    }
    startedAt = performance.now();
    playing = true;
    playBtn.textContent = "Play";
    raf = requestAnimationFrame(tick);
  };

  const pause = (): void => {
    if (startedAt !== null) {
      elapsed += performance.now() - startedAt;
      startedAt = null;
    }
    playing = false;
    cancelAnimationFrame(raf);
    tl?.pause();
    update(performance.now());
  };

  const restart = (): void => {
    playing = false;
    cancelAnimationFrame(raf);
    tl?.cancel();
    finishTl?.cancel();
    finishTl = null;
    tl = build(EXPLAINER60_TIMELINE.steps);
    elapsed = 0;
    startedAt = performance.now();
    playing = true;
    playBtn.textContent = "Play";
    // Freshly built: restart replays the opening from the top (#66).
    tl.restart();
    fresh = false;
    raf = requestAnimationFrame(tick);
  };

  // Seek (§6.3): finish all steps before the chapter, then play a
  // suffix timeline from the chapter onward (its `at` offsets rebased
  // to the chapter start). The finished prefix is left finished — its
  // fill holds the chapter-boundary state (e.g. the previous caption
  // stays faded out) until the suffix plays over it.
  const seekTo = (index: number): void => {
    const chapterAt = EXPLAINER60_CHAPTERS[index]?.at ?? 0;
    const steps = EXPLAINER60_TIMELINE.steps;
    const split = steps.findIndex(
      (step) => step.at !== undefined && parseTimeMs(step.at) === chapterAt,
    );
    const splitIdx = split === -1 ? 0 : split;
    pause();
    tl?.cancel();
    finishTl?.cancel();
    finishTl = null;
    if (splitIdx > 0) {
      finishTl = build(steps.slice(0, splitIdx));
      finishTl.finish();
    }
    const suffix = steps.slice(splitIdx).map((step) => ({
      ...step,
      ...(step.at !== undefined
        ? { at: (parseTimeMs(step.at) ?? 0) - chapterAt }
        : {}),
    }));
    tl = build(suffix);
    elapsed = chapterAt;
    startedAt = performance.now();
    playing = true;
    playBtn.textContent = "Play";
    // Freshly built suffix: restart plays the chapter's opening from
    // the top (#66).
    tl.restart();
    fresh = false;
    update(performance.now());
    raf = requestAnimationFrame(tick);
  };

  playBtn.addEventListener("click", play);
  pauseBtn.addEventListener("click", pause);
  restartBtn.addEventListener("click", restart);
  // Keyboard (§6.3): Space toggles play/pause when the player is
  // focused; Left/Right jump one chapter back/forward.
  player.addEventListener("keydown", (event) => {
    if (event.key === " ") {
      event.preventDefault();
      if (playing) pause();
      else play();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      const current = markers.findIndex((m) =>
        m.hasAttribute("aria-current"),
      );
      seekTo(Math.min(EXPLAINER60_CHAPTERS.length - 1, current + 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const current = markers.findIndex((m) =>
        m.hasAttribute("aria-current"),
      );
      seekTo(Math.max(0, current - 1));
    }
  });

  tl = build(EXPLAINER60_TIMELINE.steps);
  update(performance.now());
}
