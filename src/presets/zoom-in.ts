// zoom-in — enter preset (spec §8.1). `scale` is the far endpoint:
// the default 0.9 grows to 1; `scale: 1.15` starts big and settles.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const zoomIn: PresetDefinition = {
  name: "zoom-in",
  family: "enter",
  description: "Fade in while scaling up from the scale endpoint.",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "scale", from: "scale", to: 1 },
  ],
  defaults: { duration: 600, easing: "smooth", scale: 0.9 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("zoom-in", zoomIn);
