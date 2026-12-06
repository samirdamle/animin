// ken-burns — loop preset (spec §8.4). A slow cinematic zoom and pan.
// The image flagship. The zoom endpoint is a `scale` param (default
// 1.15) so a demo can show a deeper zoom without touching the default:
// the demo runs it at `scale: 1.3` (demo spec §3.1, #73), the library
// default stays the slow 12 s drift.
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const kenBurns: PresetDefinition = {
  name: "ken-burns",
  family: "loop",
  description: "A slow cinematic zoom and pan.",
  effects: [
    { name: "scale", from: 1, to: "scale" },
    { name: "translate", from: { x: 0, y: 0 }, to: { x: -8, y: -6 } },
  ],
  defaults: {
    duration: 12000,
    easing: "ease-in-out",
    direction: "alternate",
    iterations: "infinite",
    scale: 1.15,
  },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("ken-burns", kenBurns);
