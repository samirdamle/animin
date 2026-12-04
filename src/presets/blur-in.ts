// blur-in — enter preset (spec §8.1). Sharpens from blur while fading in.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const blurIn: PresetDefinition = {
  name: "blur-in",
  family: "enter",
  description: "Fade in while sharpening from blur.",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "filter", from: { blur: "blur" }, to: { blur: 0 } },
  ],
  defaults: { duration: 600, easing: "smooth", blur: 8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("blur-in", blurIn);
