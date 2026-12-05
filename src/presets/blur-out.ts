// blur-out — exit preset (spec §8.2). Blurs while fading out.
//
// Two beats (#69), the mirror of blur-in: the blur runs in the first
// half while the element is fully visible, then the fade runs in the
// second half. The old single-clock version reached only ~1.5 px of its
// 8 px blur while opacity was still ≥ 0.8 — the fuzz was invisible.
// This definition is exactly blur-in with `mode: "out"` (Rule M mirrors
// the keyframe offsets), as §8 requires.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const blurOut: PresetDefinition = {
  name: "blur-out",
  family: "exit",
  description: "Blur while fully visible, then fade out.",
  effects: [
    {
      name: "opacity",
      keyframes: [
        { value: 1, offset: 0 },
        { value: 1, offset: 0.5 },
        { value: 0, offset: 1 },
      ],
    },
    {
      name: "filter",
      keyframes: [
        { value: { blur: 0 }, offset: 0 },
        { value: { blur: "blur" }, offset: 0.5 },
        { value: { blur: "blur" }, offset: 1 },
      ],
    },
  ],
  defaults: { duration: 400, easing: "smooth", blur: 8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("blur-out", blurOut);
