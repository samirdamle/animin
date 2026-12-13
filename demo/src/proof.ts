// Act 6 — Principles & proof, live panels (demo spec §3.6).
//
// Determinism: one animin() call on two elements — same config, same
// motion, in sync by construction. Reduced motion: the same animation
// twice, once with reducedMotion "off" (so it animates on any OS, and
// the contrast stays visible) and once with "instant" (jumps to its
// end state). The forced "off" is deliberate here — the panel
// demonstrates the degradation itself, so the header toggle must not
// override it.

import { animin } from "@samirdamle/animin";
import { motionConfig } from "./chrome";

export const DETERMINISM_CONFIG = { preset: "fade", direction: "top", duration: 600 } as const;
export const REDUCED_MOTION_CONFIG = { preset: "fade", direction: "top", duration: 600 } as const;

export function wireProof(root: ParentNode = document): void {
  const detReplay = root.querySelector<HTMLButtonElement>("#det-replay");
  const playDeterminism = (): void => {
    const a = root.querySelector("#det-a");
    const b = root.querySelector("#det-b");
    if (!a || !b) return;
    animin([a, b], { ...DETERMINISM_CONFIG, ...motionConfig() });
  };
  playDeterminism();
  detReplay?.addEventListener("click", playDeterminism);

  const rmReplay = root.querySelector<HTMLButtonElement>("#rm-replay");
  const playReduced = (): void => {
    const normal = root.querySelector("#rm-normal");
    const reduced = root.querySelector("#rm-reduced");
    if (!normal || !reduced) return;
    animin(normal, { ...REDUCED_MOTION_CONFIG, reducedMotion: "off" });
    animin(reduced, { ...REDUCED_MOTION_CONFIG, reducedMotion: "instant" });
  };
  playReduced();
  rmReplay?.addEventListener("click", playReduced);
}
