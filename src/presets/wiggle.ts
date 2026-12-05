// wiggle — emphasis preset (spec §8.3). A playful rotation wiggle (deg).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const wiggle: PresetDefinition = {
  name: "wiggle",
  family: "emphasis",
  description: "A playful rotation wiggle.",
  effects: [{ name: "rotate", keyframes: [-3, 3, -2, 2, 0] }],
  defaults: { duration: 500, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("wiggle", wiggle);
