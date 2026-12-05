// pulse — emphasis preset (spec §8.3). A gentle scale pulse, twice.
// 1.12, not 1.05 (#59): at 1.05 the swell is ~3 px on the gallery's
// 64 px sample and reads as nothing happening; 1.12 matches heartbeat's
// peak and is clearly visible at phone width.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const pulse: PresetDefinition = {
  name: "pulse",
  family: "emphasis",
  description: "A gentle scale pulse, twice.",
  effects: [{ name: "scale", keyframes: [1, 1.12, 1] }],
  defaults: { duration: 500, easing: "smooth", iterations: 2 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("pulse", pulse);
