// fade-up — enter preset (spec §8.1). The flagship enter.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fadeUp: PresetDefinition = {
  name: "fade-up",
  family: "enter",
  description: "Fade in while rising from below.",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "translate", from: { x: 0, y: "distance" }, to: { x: 0, y: 0 } },
  ],
  defaults: { duration: 600, easing: "smooth", distance: 24 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade-up", fadeUp);
