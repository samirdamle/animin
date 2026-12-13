// gradient-fade — enter preset (spec §8.1, #146). A stationary
// element revealed by a soft mask front travelling in `direction`
// (default `bottom`: top → bottom). No translation, no whole-element
// opacity — the gradient counterpart of wipe-in. `direction` and
// `softness` substitute into the mask stops (compiler, §4.3); Exit
// (Rule M) removes behind a front travelling the same direction.
import { registerPreset } from "../registry";
import type { MaskValue, PresetDefinition } from "../types";

export const gradientFade: PresetDefinition = {
  name: "gradient-fade",
  family: "enter",
  description: "Reveal with a soft travelling gradient fade.",
  effects: [
    {
      name: "mask",
      // Bare-string params substitute at compile time (§4.3) —
      // the casts name that contract for the type checker.
      from: { direction: "direction", softness: "softness", at: 0 } as unknown as MaskValue,
      to: { direction: "direction", softness: "softness", at: 1 } as unknown as MaskValue,
    },
  ],
  defaults: { duration: 600, easing: "smooth", direction: "bottom", softness: 0.35 },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("gradient-fade", gradientFade);
