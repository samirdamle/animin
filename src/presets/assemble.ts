// assemble — SVG preset (spec §8.5, §11, #121). Composition, not a
// primitive: a stagger of directional fade (direction: "top") over the target's element children
// (gap default 80, child `distance` default 24 forwarded). It has no effects of its own — `animin()` expands it (§11) and
// the compiler refuses to compile it (ANIMIN_UNSUPPORTED). The
// definition exists so the catalogue, `preset()`, and `presets.json`
// can name it like every other preset.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const assemble: PresetDefinition = {
  name: "assemble",
  family: "svg",
  description: "Stagger directional fade over a container's children.",
  effects: [],
  defaults: { duration: 600, easing: "smooth", gap: 80, distance: 24 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("assemble", assemble);
