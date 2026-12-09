// float — loop preset (spec §8.4, #121). A slow endless vertical
// drift of `distance` (default 10 px).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const float: PresetDefinition = {
  name: "float",
  family: "loop",
  description: "A slow endless vertical drift.",
  effects: [
    { name: "translate", from: { x: 0, y: 0 }, to: { x: 0, y: "-distance" } },
  ],
  defaults: {
    duration: 3000,
    easing: "ease-in-out",
    direction: "alternate",
    iterations: "infinite",
    distance: 10,
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("float", float);
