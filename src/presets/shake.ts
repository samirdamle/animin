// shake — emphasis preset (spec §8.3, #115, #121). A quick shake
// whose peak amplitude is `distance` (default 8 px; the inner stops
// scale at 0.75× — the registry resolver applies it, §9.3)
// along the selected direction: horizontal by default (`left` /
// `right`), vertical for `top` / `bottom` — the registry resolver
// rewrites the keyframes onto the y axis (§9.3); the data below
// carries the default horizontal form.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const shake: PresetDefinition = {
  name: "shake",
  family: "emphasis",
  description: "A quick shake along the selected direction.",
  effects: [
    {
      name: "translate",
      keyframes: [{ x: 0 }, { x: -8 }, { x: 8 }, { x: -6 }, { x: 6 }, { x: 0 }],
    },
  ],
  defaults: { duration: 500, easing: "smooth", direction: "left", distance: 8 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("shake", shake);
