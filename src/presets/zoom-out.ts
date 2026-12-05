// zoom-out — exit preset (spec §8.2). `scale` is the far endpoint:
// the default 0.8 shrinks to it; `scale: 1.15` grows as it leaves.
//
// Two beats (#69), the mirror of zoom-in: the scale shrinks in the
// first half while the element is fully visible, then the fade runs in
// the second half. The old single-clock version shrank only 1.2 px of
// its 6.4 px while opacity was still ≥ 0.8 — the shrink was invisible.
// This definition is exactly zoom-in with `mode: "out"` (Rule M mirrors
// the keyframe offsets), as §8 requires.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const zoomOut: PresetDefinition = {
  name: "zoom-out",
  family: "exit",
  description: "Shrink to the scale endpoint, then fade out.",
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
      name: "scale",
      keyframes: [
        { value: 1, offset: 0 },
        { value: "scale", offset: 0.5 },
        { value: "scale", offset: 1 },
      ],
    },
  ],
  defaults: { duration: 400, easing: "smooth", scale: 0.8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("zoom-out", zoomOut);
