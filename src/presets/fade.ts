// fade — enter/exit core preset (spec §8.1, #150). Pure opacity by
// default; optional `direction` (top/bottom/left/right, naming travel)
// adds a translate of `distance` (default 24): Enter starts opposite
// the travel direction and arrives, Exit (`mode: "exit"`) leaves toward
// it. The registry resolver builds the translate (§9.3) because the
// pre-inversion form differs by mode. Replaces directional fade/down/left/right,
// fade Exit, fade Exit direction top, and slide-out.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const fade: PresetDefinition = {
  name: "fade",
  family: "enter",
  description: "Fade opacity, optionally travelling in a direction.",
  effects: [{ name: "opacity", from: 0, to: 1 }],
  defaults: { duration: 600, easing: "smooth" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("fade", fade);
