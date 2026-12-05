// marquee — loop preset (spec §8.4). A seamless horizontal scroll.
// The author duplicates the content so the -50% loop point is seamless
// (§17 Q11); the library never clones nodes.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const marquee: PresetDefinition = {
  name: "marquee",
  family: "loop",
  description: "A seamless horizontal scroll (author duplicates content).",
  effects: [
    { name: "translate", from: { x: 0 }, to: { x: "-50%" } },
  ],
  defaults: { duration: 8000, easing: "linear", iterations: "infinite" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("marquee", marquee);
