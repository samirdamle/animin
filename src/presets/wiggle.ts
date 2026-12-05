// wiggle — emphasis preset (spec §8.3). A playful rotation wiggle (deg).
// ±6°, not ±3° (#59): at ±3° the 64 px sample's edges move under 2 px
// and the preset reads as dead; ±6° moves them ~5 px — clearly visible
// without turning the wiggle into a wobble.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const wiggle: PresetDefinition = {
  name: "wiggle",
  family: "emphasis",
  description: "A playful rotation wiggle.",
  effects: [{ name: "rotate", keyframes: [-6, 6, -4, 4, 0] }],
  defaults: { duration: 500, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("wiggle", wiggle);
