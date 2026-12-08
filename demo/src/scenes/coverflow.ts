// Scene G — Coverflow (demo spec §4.7, library §9.6, #109).
//
// The host owns state and input; Animin owns the motion. This module
// is the host: it holds the active index, wires Prev/Next, card
// clicks, and arrow keys, and calls `coverflow()` on every change.
// The helper adds no listeners of its own. No drag/swipe in v1.

import { coverflow, type CoverflowOptions } from "@samirdamle/animin";
import { isReducedMotion, showConfig } from "../chrome";

/** The options this scene runs (also shown in "View config"). */
export const COVERFLOW_OPTIONS: CoverflowOptions = {
  active: 3,
  angle: 45,
  perspective: 1000,
  spacing: 0.55,
  depth: 140,
  scale: 0.88,
  opacity: 0.72,
  visible: 3,
  duration: 600,
  easing: "smooth",
};

export function wireCoverflow(root: ParentNode = document): void {
  const stage = root.querySelector<HTMLElement>("#coverflow-stage");
  const prev = root.querySelector<HTMLButtonElement>("#coverflow-prev");
  const next = root.querySelector<HTMLButtonElement>("#coverflow-next");
  const readout = root.querySelector<HTMLElement>("#coverflow-readout");
  if (!stage || !prev || !next || !readout) return;
  const cards = Array.from(stage.children) as HTMLElement[];
  let active = COVERFLOW_OPTIONS.active;

  const render = (): void => {
    coverflow(stage, {
      ...COVERFLOW_OPTIONS,
      active,
      // The demo motion toggle means what it says (chrome.ts): on =
      // flat static layout, off = full 3D on any OS.
      reducedMotion: isReducedMotion() ? "instant" : "off",
    });
    readout.textContent = `${active + 1} / ${cards.length}`;
    prev.disabled = active === 0;
    next.disabled = active === cards.length - 1;
  };
  const go = (index: number): void => {
    const clamped = Math.min(cards.length - 1, Math.max(0, index));
    if (clamped === active) return;
    active = clamped;
    render();
  };

  prev.addEventListener("click", () => go(active - 1));
  next.addEventListener("click", () => go(active + 1));
  cards.forEach((card, i) =>
    card.addEventListener("click", () => go(i)),
  );
  stage.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(active - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      go(active + 1);
    }
  });
  document.addEventListener("animin:motion-change", render);

  showConfig("#coverflow-config", { coverflow: COVERFLOW_OPTIONS });
  render();
}
