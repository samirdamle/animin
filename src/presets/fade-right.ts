// fade-right — enter preset (spec §8.1). Enters from the left, moving right.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fadeRight: PresetDefinition = {
  name: "fade-right",
  family: "enter",
  description: "Fade in while moving right (enters from the left).",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "translate", from: { x: "-distance", y: 0 }, to: { x: 0, y: 0 } },
  ],
  defaults: { duration: 600, easing: "smooth", distance: 24 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade-right", fadeRight);
