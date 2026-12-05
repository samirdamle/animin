// rise-out — exit preset (spec §8.2). The mirror of fade-up is NOT
// this: reversing fade-up moves down while fading; rise-out moves up.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const riseOut: PresetDefinition = {
  name: "rise-out",
  family: "exit",
  description: "Fade out while rising.",
  effects: [
    { name: "opacity", from: 1, to: 0 },
    { name: "translate", from: { x: 0, y: 0 }, to: { x: 0, y: "-distance" } },
  ],
  defaults: { duration: 400, easing: "smooth", distance: 24 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("rise-out", riseOut);
