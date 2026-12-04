// ken-burns — loop preset (spec §8.4). A slow cinematic zoom and pan.
// The image flagship.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const kenBurns: PresetDefinition = {
  name: "ken-burns",
  family: "loop",
  description: "A slow cinematic zoom and pan.",
  effects: [
    { name: "scale", from: 1, to: 1.15 },
    { name: "translate", from: { x: 0, y: 0 }, to: { x: -8, y: -6 } },
  ],
  defaults: {
    duration: 12000,
    easing: "ease-in-out",
    direction: "alternate",
    iterations: "infinite",
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("ken-burns", kenBurns);
