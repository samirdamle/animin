// float — loop preset (spec §8.4). A slow endless vertical drift.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const float: PresetDefinition = {
  name: "float",
  family: "loop",
  description: "A slow endless vertical drift.",
  effects: [
    { name: "translate", from: { x: 0, y: 0 }, to: { x: 0, y: -10 } },
  ],
  defaults: {
    duration: 3000,
    easing: "ease-in-out",
    direction: "alternate",
    iterations: "infinite",
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("float", float);
