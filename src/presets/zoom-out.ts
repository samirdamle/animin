// zoom-out — exit preset (spec §8.2). `scale` is the far endpoint:
// the default 0.9 shrinks to it; `scale: 1.15` grows as it leaves.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const zoomOut: PresetDefinition = {
  name: "zoom-out",
  family: "exit",
  description: "Fade out while scaling down to the scale endpoint.",
  effects: [
    { name: "opacity", from: 1, to: 0 },
    { name: "scale", from: 1, to: "scale" },
  ],
  defaults: { duration: 400, easing: "smooth", scale: 0.9 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("zoom-out", zoomOut);
