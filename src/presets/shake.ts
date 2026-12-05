// shake — emphasis preset (spec §8.3). A quick horizontal shake (px).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const shake: PresetDefinition = {
  name: "shake",
  family: "emphasis",
  description: "A quick horizontal shake.",
  effects: [
    {
      name: "translate",
      keyframes: [{ x: 0 }, { x: -8 }, { x: 8 }, { x: -6 }, { x: 6 }, { x: 0 }],
    },
  ],
  defaults: { duration: 500, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("shake", shake);
