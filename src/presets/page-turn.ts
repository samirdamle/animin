// page-turn — enter preset (spec §8.1, #110). Single-sided 3D page
// turn over `tilt` + opacity: the element hinges at its left edge
// (default) or right edge (`direction`), rotating around the vertical
// axis. The definition below carries the default (left hinge, angle
// 90, perspective 1000, depth 0) in the natural `enter` direction —
// rotateY -90 → 0, opacity 0 → 1 by offset 1/3, then held. Rule M
// `mode: "exit"` inverts it: rotateY 0 → -90 with opacity 1 → 0 in
// the last third. The registry resolver (§9.3) rewrites the tilt
// stops for the effective direction/angle/perspective/depth and
// injects the hinge origin, because the intermediate tilt stop
// (offset 1/3, two-thirds of the angle remaining) is arithmetic a
// bare-string param substitution cannot express — without it the
// merged keyframes would pin the tilt at its start value until the
// opacity beat ends. An explicit `origin` (Rule N) overrides the
// hinge. No back face, no `backface-visibility` contract.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const pageTurn: PresetDefinition = {
  name: "page-turn",
  family: "enter",
  description: "Turn like a page, hinged at the left or right edge.",
  effects: [
    {
      name: "tilt",
      keyframes: [
        { value: { y: -90, perspective: 1000, depth: 0 }, offset: 0 },
        { value: { y: -60, perspective: 1000, depth: 0 }, offset: 1 / 3 },
        { value: { y: 0, perspective: 1000, depth: 0 }, offset: 1 },
      ],
    },
    {
      name: "opacity",
      keyframes: [
        { value: 0, offset: 0 },
        { value: 1, offset: 1 / 3 },
        { value: 1, offset: 1 },
      ],
    },
  ],
  defaults: {
    duration: 600,
    easing: "smooth",
    direction: "left",
    angle: 90,
    perspective: 1000,
    depth: 0,
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("page-turn", pageTurn);
