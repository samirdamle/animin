// wipe-in — enter preset (spec §8.1). Reveals upward by default;
// `direction` selects the edge (the registry resolves it, §9.3 — the
// from/to below carry the default edge, `bottom`).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const wipeIn: PresetDefinition = {
  name: "wipe-in",
  family: "enter",
  description: "Reveal with a clip-path wipe.",
  effects: [
    { name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" },
  ],
  defaults: { duration: 600, easing: "smooth", direction: "bottom" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("wipe-in", wipeIn);
