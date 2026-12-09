// slide-out — exit preset (spec §8.2, #121). Travel is `distance`
// (default 64 px) + fade, never
// off-viewport; `direction` selects the side (the registry resolves it,
// §9.3 — the to below carries the default side, `left`).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const slideOut: PresetDefinition = {
  name: "slide-out",
  family: "exit",
  description: "Fade out while sliding sideways.",
  effects: [
    { name: "opacity", from: 1, to: 0 },
    { name: "translate", from: { x: 0, y: 0 }, to: { x: "-distance", y: 0 } },
  ],
  defaults: { duration: 400, easing: "smooth", direction: "left", distance: 64 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("slide-out", slideOut);
