// fade-out — exit preset (spec §8.2).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fadeOut: PresetDefinition = {
  name: "fade-out",
  family: "exit",
  description: "Fade opacity out.",
  effects: [{ name: "opacity", from: 1, to: 0 }],
  defaults: { duration: 400, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade-out", fadeOut);
