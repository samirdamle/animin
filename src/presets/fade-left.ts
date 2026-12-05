// fade-left — enter preset (spec §8.1). Enters from the right, moving left.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fadeLeft: PresetDefinition = {
  name: "fade-left",
  family: "enter",
  description: "Fade in while moving left (enters from the right).",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "translate", from: { x: "distance", y: 0 }, to: { x: 0, y: 0 } },
  ],
  defaults: { duration: 600, easing: "smooth", distance: 24 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade-left", fadeLeft);
