// blur-out — exit preset (spec §8.2). Blurs while fading out.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const blurOut: PresetDefinition = {
  name: "blur-out",
  family: "exit",
  description: "Fade out while blurring.",
  effects: [
    { name: "opacity", from: 1, to: 0 },
    { name: "filter", from: { blur: 0 }, to: { blur: "blur" } },
  ],
  defaults: { duration: 400, easing: "smooth", blur: 8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("blur-out", blurOut);
