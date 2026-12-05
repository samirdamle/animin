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

/** One slider row: `input` updates the code + readout live and never
 *  replays (spec §6.1 — buttons act, sliders set). `delay` is the only
 *  slider whose key is conditional: 0 removes it, above 0 adds it. */
function wireSlider(card: Element, slider: HTMLInputElement): void {
  const key = slider.dataset.control ?? "";
  const output = card.querySelector<HTMLOutputElement>(
    `[data-value="${key}"]`,
  );
  slider.addEventListener("input", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    const value = Number(slider.value);
    const shown: Record<string, unknown> = { ...config };
    if (key === "delay" && value === 0) delete shown.delay;
    else shown[key] = value;
    writeShownConfig(card, shown);
    if (output) output.textContent = formatControlValue(key, value);
  });
}

/** One easing push button: update the code, mark this button pressed,
 *  and replay immediately — a discrete choice shows itself at once. */
function wireEasingButton(card: Element, button: HTMLButtonElement): void {
  const easing = button.dataset.galleryEasing ?? "";
  button.addEventListener("click", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    const shown: Record<string, unknown> = { ...config, easing };
    writeShownConfig(card, shown);
    for (const other of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-easing]"),
    )) {
      other.setAttribute(
        "aria-pressed",
        String(other === button),
      );
    }
    playCard(card);
  });
}

/** One mode push button (Enter / Exit): flip `mode` from the card's
 *  natural direction, update the code, mark this button pressed, and
 *  replay — the same behaviour the old single toggle had, as two
 *  buttons. The labels are human words; the config value they write is
 *  still `mode: "in" | "out"` (library Rule M). When the chosen
 *  direction IS the natural one the `mode` key drops out of the shown
 *  config; otherwise it is explicit. */
function wireModeButton(card: Element, button: HTMLButtonElement): void {
  const natural = (card as HTMLElement).dataset.natural ?? "none";
  const dir = button.dataset.galleryMode ?? "";
  button.addEventListener("click", () => {
    const config = cardShownConfig(card);
    if (!config) return;
    const shown: Record<string, unknown> = { ...config };
    if (dir === natural) delete shown.mode;
    else shown.mode = dir;
    writeShownConfig(card, shown);
    for (const other of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-mode]"),
    )) {
      other.setAttribute("aria-pressed", String(other === button));
    }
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
  for (const card of cards) {
    const play = card.querySelector<HTMLButtonElement>("[data-gallery-play]");
    play?.addEventListener("click", () => playCard(card));

    for (const slider of Array.from(
      card.querySelectorAll<HTMLInputElement>('input[type="range"]'),
    )) {
      wireSlider(card, slider);
    }
    for (const button of Array.from(
      card.querySelectorAll<HTMLButtonElement>("[data-gallery-easing]"),
    )) {
      wireEasingButton(card, button);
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
      wireModeButton(card, button);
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
