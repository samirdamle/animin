// bounce — emphasis preset (spec §8.3, #116). A small bounce (px)
// toward the selected direction: up by default (`top`), or
// `bottom` / `left` / `right` — the registry resolver rewrites
// the keyframes (§9.3); the data below carries the default up form.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const bounce: PresetDefinition = {
  name: "bounce",
  family: "emphasis",
  description: "A small bounce toward the selected direction.",
  effects: [
    { name: "translate", keyframes: [{ y: 0 }, { y: -12 }, { y: 0 }] },
  ],
  defaults: { duration: 500, easing: "smooth", direction: "top" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("bounce", bounce);
