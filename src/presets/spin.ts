// spin — loop preset (spec §8.4). A continuous rotation.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const spin: PresetDefinition = {
  name: "spin",
  family: "loop",
  description: "A continuous rotation.",
  effects: [{ name: "rotate", from: 0, to: 360 }],
  defaults: { duration: 2000, easing: "linear", iterations: "infinite" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("spin", spin);
