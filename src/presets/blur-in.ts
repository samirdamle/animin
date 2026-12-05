// blur-in — enter preset (spec §8.1). Sharpens from blur while fading in.
//
// Two beats (#69), the same fix as zoom-in: the fade completes in the
// first half while the blur holds, then the blur sharpens in the second
// half while the element is fully visible. Measured on the old
// single-clock version, only ~2 px of the 8 px blur range remained by
// the time opacity reached 0.8, and the pixel-change curve was
// indistinguishable from a plain fade — the sharpening read as nothing
// but a fainter fade. Now the sharpening is its own visible phase.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const blurIn: PresetDefinition = {
  name: "blur-in",
  family: "enter",
  description: "Fade in, then sharpen from blur while fully visible.",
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
      name: "filter",
      keyframes: [
        { value: { blur: "blur" }, offset: 0 },
        { value: { blur: "blur" }, offset: 0.5 },
        { value: { blur: 0 }, offset: 1 },
      ],
    },
  ],
  defaults: { duration: 600, easing: "smooth", blur: 8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("blur-in", blurIn);
