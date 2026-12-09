// spin — loop preset (spec §8.4, #116). A continuous rotation:
// clockwise by default (`direction: "right"`), anticlockwise for
// `direction: "left"` — the registry resolver flips the rotate
// end value (§9.3); the data below carries the clockwise form.
// There are no `clockwise` / `anticlockwise` enum values: `right`
// is clockwise, `left` is anticlockwise.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const spin: PresetDefinition = {
  name: "spin",
  family: "loop",
  description: "A continuous rotation — right is clockwise, left anticlockwise.",
  effects: [{ name: "rotate", from: 0, to: 360 }],
  defaults: {
    duration: 2000,
    easing: "linear",
    iterations: "infinite",
    direction: "right",
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("spin", spin);
