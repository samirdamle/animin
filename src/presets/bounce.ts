// bounce — emphasis preset (spec §8.3). A small vertical bounce (px).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const bounce: PresetDefinition = {
  name: "bounce",
  family: "emphasis",
  description: "A small vertical bounce.",
  effects: [
    { name: "translate", keyframes: [{ y: 0 }, { y: -12 }, { y: 0 }] },
  ],
  defaults: { duration: 500, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("bounce", bounce);
