// pulse — emphasis preset (spec §8.3). A gentle scale pulse, twice.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const pulse: PresetDefinition = {
  name: "pulse",
  family: "emphasis",
  description: "A gentle scale pulse, twice.",
  effects: [{ name: "scale", keyframes: [1, 1.05, 1] }],
  defaults: { duration: 500, easing: "smooth", iterations: 2 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("pulse", pulse);
