// zoom-in — enter preset (spec §8.1). `scale` is the far endpoint:
// the default 0.8 grows to 1; `scale: 1.15` starts big and settles.
//
// Two beats (#69): the fade completes in the first half while the scale
// holds at the endpoint, then the scale grows in the second half while
// the element is fully visible. Both effects on one 600 ms clock with
// the fast-starting `smooth` easing used to mask the growth — the fade
// won the race for attention over a 10% size change, so the zoom read
// as a side effect of appearing. The range is 0.8, not 0.9, for the
// same reason pulse went to 1.12 in #59: 10% on a 64 px sample is 6 px,
// most of it while still fading in; 20% is 13 px, all of it visible.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const zoomIn: PresetDefinition = {
  name: "zoom-in",
  family: "enter",
  description: "Fade in, then grow from the scale endpoint while fully visible.",
  effects: [
    {
      name: "opacity",
      keyframes: [
        { value: 0, offset: 0 },
        { value: 1, offset: 0.5 },
        { value: 1, offset: 1 },
      ],
    },
    {
      name: "scale",
      keyframes: [
        { value: "scale", offset: 0 },
        { value: "scale", offset: 0.5 },
        { value: 1, offset: 1 },
      ],
    },
  ],
  defaults: { duration: 600, easing: "smooth", scale: 0.8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("zoom-in", zoomIn);
