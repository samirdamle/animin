// Gallery runtime wiring (demo spec §3.2, §6.1; step D4).
//
// The cards are server-rendered by scripts/gallery.mjs from
// presets.json. This module wires them: Play runs the card's shown
// config on its sample element; the per-card control panel edits that
// shown config — sliders update the code live and never replay,
// push buttons (easing, mode, direction) update the code and replay.
//
// The shown config is the source of truth: Play parses the card's
// <code> text — what you see is what runs. Each card owns its instance:
// replaying cancels the previous animation on that sample (§5.3
// interrupt "cancel" is the default).
//
// Shared control state (#86): duration, distance, stagger gap, delay,
// easing, and Mode are ONE state for the whole gallery, not per-card.
// Changing any of them on any card writes the shared state first, then
// re-renders all 21 cards (slider positions + readouts, `aria-pressed`,
// shown code). Each card keeps its own preset — syncing never changes
// what a card animates, only how. Direction is the deliberate
// exception: it stays per-card, because on the Fade card it swaps the
// preset, on Wipe/slide-out it sets an edge, and elsewhere it is
// disabled — syncing it would change other cards' presets, which is
// not "the same selection".
//
// At-rest identity (§6.1): with every control at its starting position
// the shown config is exactly `{ preset, ...defaults }`. A control that
// returns to its starting value removes the key it added — `delay` is
// present only above 0, `mode` only when flipped from the card's natural
// direction (rendered as `data-natural` on the card). Direction is the
// exception that proves the rule: on a "key" card (Wipe, slide-out)
// `direction` is a defaults key, so returning to the starting direction
// restores the default value instead of deleting the key.
//
// 21 cards for 25 presets (#68): the four fade directions share one
// Directional fade card (Direction swaps the preset) and wipe-in/out share one
// Wipe card (Direction sets the `direction` key). The catalogue is
// unchanged — 25 presets, grouped in the gallery only.

import { animin, type AnimationConfig } from "@samirdamle/animin";
// PRESETS is imported as a USED value, not a bare side-effect import:
// the package declares "sideEffects": false, so esbuild silently drops
// `import "@samirdamle/animin/presets"` and the bundle then throws
// "expected a known preset name" on the first preset call — caught by
// scripts/smoke-demo.mjs. Importing the catalogue array pulls all 25
// preset modules into the graph, and each self-registers on import.
import { PRESETS } from "@samirdamle/animin/presets";
import { motionConfig } from "./chrome";

/** The gallery card count (demo spec §3.2, #68): 25 presets − 3 folded
 *  fade directions − 1 folded wipe-out = 21 cards. test/demo.test.ts
 *  cross-checks this against `renderGallery`, so drift fails loudly
 *  instead of shipping a short gallery. */
export const GALLERY_CARD_COUNT = 21;

/** The element a card's preset animates (demo spec §6.1). */
export function sampleElement(card: Element): Element | null {
  const drawIn = card.querySelector(".sample-svg path");
  if (drawIn) return drawIn;
  const assemble = card.querySelector(".assemble-sample");
  if (assemble) return assemble;
  return (
    card.querySelector(".sample-square") ??
    card.querySelector(".sample-marquee")
  );
}

/** Parse the config the card shows. Returns null when it does not parse
 *  (build-generated JSON — this should never happen; the button then
 *  does nothing rather than running a wrong config). */
export function cardShownConfig(card: Element): AnimationConfig | null {
  const code = card.querySelector(".card-config");
  if (!code?.textContent) return null;
  try {
    return JSON.parse(code.textContent) as AnimationConfig;
  } catch {
    return null;
  }
}

/** Write a config back to the card's shown `<pre>` (compact JSON, as
 *  rendered). Every control change goes through here — the code is the
 *  source of truth, so the write IS the state change. */
export function writeShownConfig(
  card: Element,
  shown: Record<string, unknown>,
): void {
  const code = card.querySelector(".card-config");
  if (code) code.textContent = JSON.stringify(shown);
}

/** "600 ms" / "24 px" — the slider value readout (mirrors
 *  scripts/gallery.mjs `formatControlValue`; the two must agree, and
 *  the render-time value is the test's cross-check). */
export function formatControlValue(key: string, value: number): string {
  return key === "distance" ? `${value} px` : `${value} ms`;
}

function playCard(card: Element): void {
  const config = cardShownConfig(card);
  const sample = sampleElement(card);
  if (!config || !sample) return;
  animin(sample, { ...config, ...motionConfig() });
}

/** Keys synced across all gallery cards (#86). Direction is the
 *  deliberate exception — it stays per-card (see `wireDirectionButton`).
 *  Slider keys are numbers; `easing` is a built-in name; `mode` is the
 *  config value behind the Enter / Exit labels (library Rule M). */
type SharedControlKey =
  | "duration"
  | "distance"
  | "gap"
  | "delay"
  | "easing"
  | "mode";

/** Slider keys of the shared state. */
type SharedSliderKey = "duration" | "distance" | "gap" | "delay";

/** One shared control state for the gallery (#86): the values every
 *  card shows for the synced keys. A key absent here is at rest — the
 *  card shows its own default. The state holds VALUES, not per-card
 *  defaults: once a value is set, every card it applies to shows that
 *  value (clamped to the card's own slider range), and there is no
 *  per-card "back to my default" — reload restores the at-rest gallery.
 *  The only key-removing cases are the existing ones — delay 0 and
 *  mode-at-natural — now applied to all cards. Created fresh per
 *  `wireGallery` call, so a re-render starts from at-rest. */
type GallerySharedState = {
  duration?: number;
  distance?: number;
  gap?: number;
  delay?: number;
  easing?: string;
  mode?: "in" | "out";
};

/** Apply one shared key to one card (#86): write the value into the
 *  shown config (through `writeShownConfig`, so the code stays the
 *  source of truth), move the slider / pressed state to match. A
 *  control that does not apply to this card (disabled slider or button
 *  group) is skipped — the card's config is untouched for that key,
 *  and its control stays disabled with "—". Slider values clamp to the
 *  card's own range (duration ranges differ: max is `max(2000,
 *  default)`), so the slider, readout, and code always agree on the
 *  applied value. */
function applySharedKey(
  card: Element,
  shared: GallerySharedState,
  key: SharedControlKey,
): void {
  const config = cardShownConfig(card);
  if (!config) return;
  const shown: Record<string, unknown> = { ...config };
  if (
    key === "duration" ||
    key === "distance" ||
    key === "gap" ||
    key === "delay"
  ) {
    const value = shared[key];
    if (value === undefined) return;
    const slider = card.querySelector<HTMLInputElement>(
      `[data-control="${key}"]`,
    );
    if (!slider || slider.disabled) return;
    const applied = Math.min(
      Math.max(value, Number(slider.min)),
      Number(slider.max),
    );
    if (key === "delay" && applied === 0) delete shown.delay;
    else shown[key] = applied;
    writeShownConfig(card, shown);
    slider.value = String(applied);
    const output = card.querySelector<HTMLOutputElement>(
      `[data-value="${key}"]`,
    );
    if (output) output.textContent = formatControlValue(key, applied);
    return;
  }
  if (key === "easing") {
    const value = shared.easing;
    if (value === undefined) return;
    shown.easing = value;
    writeShownConfig(card, shown);
    for (const button of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-easing]"),
    )) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.galleryEasing === value),
      );
    }
    return;
  }
  // mode
  const value = shared.mode;
  if (value === undefined) return;
  const natural = (card as HTMLElement).dataset.natural ?? "none";
  const buttons = Array.from(
    card.querySelectorAll<HTMLButtonElement>("[data-gallery-mode]"),
  );
  if (buttons.length === 0 || buttons.every((b) => b.disabled)) return;
  if (value === natural) delete shown.mode;
  else shown.mode = value;
  writeShownConfig(card, shown);
  for (const button of buttons) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.galleryMode === value),
    );
  }
}

/** Write one shared key, then re-render every card with it (#86).
 *  Only the card whose control was touched replays (and only for push
 *  buttons — sliders never replay); the other cards update silently. */
function syncSharedKey(
  cards: Element[],
  shared: GallerySharedState,
  key: SharedControlKey,
): void {
  for (const card of cards) applySharedKey(card, shared, key);
}

/** One slider row: `input` writes the shared state, then re-renders
 *  every card with the new value (spec §6.1 — buttons act, sliders
 *  set). `delay` is the only slider whose key is conditional: 0 removes
 *  it, above 0 adds it — now on all cards, not just this one. */
function wireSlider(
  card: Element,
  slider: HTMLInputElement,
  cards: Element[],
  shared: GallerySharedState,
): void {
  const key = slider.dataset.control ?? "";
  if (
    key !== "duration" &&
    key !== "distance" &&
    key !== "gap" &&
    key !== "delay"
  ) {
    return;
  }
  const sliderKey: SharedSliderKey = key;
  slider.addEventListener("input", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    shared[sliderKey] = Number(slider.value);
    syncSharedKey(cards, shared, sliderKey);
  });
}

/** One easing push button: write the shared state, re-render every
 *  card, and replay this card immediately — a discrete choice shows
 *  itself at once. */
function wireEasingButton(
  card: Element,
  button: HTMLButtonElement,
  cards: Element[],
  shared: GallerySharedState,
): void {
  const easing = button.dataset.galleryEasing ?? "";
  button.addEventListener("click", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    shared.easing = easing;
    syncSharedKey(cards, shared, "easing");
    playCard(card);
  });
}

/** One mode push button (Enter / Exit): write the shared state,
 *  re-render every card, and replay this card — the same behaviour the
 *  old single toggle had, as two buttons. The labels are human words;
 *  the config value they write is still `mode: "in" | "out"` (library
 *  Rule M). When the chosen direction IS a card's natural one the
 *  `mode` key drops out of that card's shown config; otherwise it is
 *  explicit — per card, from the one shared direction. */
function wireModeButton(
  card: Element,
  button: HTMLButtonElement,
  cards: Element[],
  shared: GallerySharedState,
): void {
  const dir = button.dataset.galleryMode ?? "";
  if (dir !== "in" && dir !== "out") return;
  button.addEventListener("click", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    shared.mode = dir;
    syncSharedKey(cards, shared, "mode");
    playCard(card);
  });
}

/** One direction push button (Up / Down / Left / Right, #68): update
 *  the code, mark this button pressed, and replay. What the button
 *  changes depends on the card's `data-direction-kind`:
 *  - "preset" (the Fade card): the button's `data-direction-value` is
 *    the preset name — the shown `preset` swaps, `data-preset` follows
 *    it, and the description updates to the new preset's, so the card
 *    never describes a preset it is not showing. Every other key is
 *    preserved: direction picks the axis, the distance slider still
 *    picks the magnitude, and `mode` still inverts.
 *  - "key" (Wipe, slide-out): the value is the edge — the shown
 *    `direction` key is set to it. `direction` is a defaults key on
 *    these cards, so returning to the starting direction restores the
 *    default value; the key is never deleted. */
function wireDirectionButton(
  card: Element,
  button: HTMLButtonElement,
): void {
  const kind = (card as HTMLElement).dataset.directionKind ?? "";
  const value = button.dataset.directionValue ?? "";
  button.addEventListener("click", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    const shown: Record<string, unknown> = { ...config };
    if (kind === "preset") {
      shown.preset = value;
      (card as HTMLElement).dataset.preset = value;
      const def = PRESETS.find((p) => p.name === value);
      const description = card.querySelector(".description");
      if (def?.description && description) {
        description.textContent = def.description;
      }
    } else {
      shown.direction = value;
    }
    writeShownConfig(card, shown);
    for (const other of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-direction]"),
    )) {
      other.setAttribute(
        "aria-pressed",
        String(other === button),
      );
    }
    playCard(card);
  });
}

export function wireGallery(root: ParentNode = document): void {
  // The cards are server-rendered from presets.json, but the runtime
  // bundle must register the same catalogue or every Play click throws.
  // This check is the second line of defence after the build-time
  // fail-loud rule (scripts/build-demo.mjs); the PRESETS import itself
  // is the first — see the import comment above.
  const cards = Array.from(root.querySelectorAll(".gallery-card"));
  if (cards.length !== GALLERY_CARD_COUNT) {
    console.warn(
      `gallery: ${cards.length} cards rendered but the gallery has ${GALLERY_CARD_COUNT} cards — the build and the bundle disagree`,
    );
  }
  // One shared control state for the gallery (#86), created fresh per
  // wiring — a re-render starts from at-rest, with every card showing
  // its own defaults.
  const shared: GallerySharedState = {};
  for (const card of cards) {
    const play = card.querySelector<HTMLButtonElement>("[data-gallery-play]");
    play?.addEventListener("click", () => playCard(card));

    for (const slider of Array.from(
      card.querySelectorAll<HTMLInputElement>('input[type="range"]'),
    )) {
      wireSlider(card, slider, cards, shared);
    }
    for (const button of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-easing]"),
    )) {
      wireEasingButton(card, button, cards, shared);
    }
    // Direction-neutral cards render their mode group disabled (§6.1)
    // — `mode` is ignored for them, so a live button would lie. A
    // disabled button fires no click, so there is nothing to wire;
    // the loop below is a no-op for them by construction.
    for (const button of Array.from(
      card.querySelectorAll<HTMLButtonElement>(
        "[data-gallery-mode]:not([disabled])",
      ),
    )) {
      wireModeButton(card, button, cards, shared);
    }
    // Direction buttons are disabled where they cannot change what
    // the card does (every card but Fade, Wipe, slide-out, and the
    // Up/Down pair on slide-out) — same rule as mode, same no-op.
    for (const button of Array.from(
      card.querySelectorAll<HTMLButtonElement>(
        "[data-gallery-direction]:not([disabled])",
      ),
    )) {
      wireDirectionButton(card, button);
    }
  }
}
