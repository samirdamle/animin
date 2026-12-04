// fade — enter preset (spec §8.1).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fade: PresetDefinition = {
  name: "fade",
  family: "enter",
  description: "Fade opacity in.",
  effects: [{ name: "opacity", from: 0, to: 1 }],
  defaults: { duration: 600, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade", fade);
