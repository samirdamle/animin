// Gallery runtime wiring (demo spec §3.2, §6.1; step D4).
//
// The cards are server-rendered by scripts/gallery.mjs from
// presets.json. This module wires them: Play runs the card's shown
// config on its sample element; the in/out toggle (enter/exit presets
// only) flips `mode`, updates the shown config, and replays.
//
// The shown config is the source of truth: Play parses the card's
// <code> text — what you see is what runs. Each card owns its instance:
// replaying cancels the previous animation on that sample (§5.3
// interrupt "cancel" is the default).

import { animin, type AnimationConfig } from "@samirdamle/animin";
// PRESETS is imported as a USED value, not a bare side-effect import:
// the package declares "sideEffects": false, so esbuild silently drops
// `import "@samirdamle/animin/presets"` and the bundle then throws
// "expected a known preset name" on the first preset call — caught by
// scripts/smoke-demo.mjs. Importing the catalogue array pulls all 25
// preset modules into the graph, and each self-registers on import.
import { PRESETS } from "@samirdamle/animin/presets";
import { motionConfig } from "./chrome";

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

function playCard(card: Element): void {
  const config = cardShownConfig(card);
  const sample = sampleElement(card);
  if (!config || !sample) return;
  animin(sample, { ...config, ...motionConfig() });
}

export function wireGallery(root: ParentNode = document): void {
  // The cards are server-rendered from presets.json, but the runtime
  // bundle must register the same catalogue or every Play click throws.
  // This check is the second line of defence after the build-time
  // fail-loud rule (scripts/build-demo.mjs); the PRESETS import itself
  // is the first — see the import comment above.
  const cards = Array.from(root.querySelectorAll(".gallery-card"));
  if (cards.length !== PRESETS.length) {
    console.warn(
      `gallery: ${cards.length} cards rendered but the preset catalogue has ${PRESETS.length} presets — the build and the bundle disagree`,
    );
  }
  for (const card of cards) {
    const play = card.querySelector<HTMLButtonElement>("[data-gallery-play]");
    play?.addEventListener("click", () => playCard(card));

    const toggle = card.querySelector<HTMLButtonElement>(
      "[data-gallery-direction]",
    );
    // Non-enter/exit cards render the toggle hidden (§6.1) — no mode
    // to flip, so nothing to wire.
    if (!toggle || toggle.hidden) continue;
    // The toggle's initial label IS the preset's natural direction
    // (gallery.mjs renders it that way); capture it once.
    const natural = toggle.textContent?.trim().toLowerCase() === "out"
      ? "out"
      : "in";
    toggle.addEventListener("click", () => {
      const config = cardShownConfig(card);
      const code = card.querySelector(".card-config");
      if (!config || !code) return;
      const current = (config.mode ?? natural) as "in" | "out";
      const next = current === "in" ? "out" : "in";
      // When the flipped mode is the natural direction the `mode` key
      // drops out of the shown config; otherwise it is explicit.
      const shown: Record<string, unknown> = { ...config };
      if (next === natural) delete shown.mode;
      else shown.mode = next;
      toggle.textContent = next === "in" ? "In" : "Out";
      code.textContent = JSON.stringify(shown);
      playCard(card);
    });
  }
}
