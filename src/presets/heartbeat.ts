// heartbeat — emphasis preset (spec §8.3). A two-beat scale thump.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const heartbeat: PresetDefinition = {
  name: "heartbeat",
  family: "emphasis",
  description: "A two-beat scale thump.",
  effects: [{ name: "scale", keyframes: [1, 1.12, 1, 1.08, 1] }],
  defaults: { duration: 700, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("heartbeat", heartbeat);
