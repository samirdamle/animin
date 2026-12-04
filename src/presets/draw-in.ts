// draw-in — SVG preset (spec §8.5, §11). Draws a stroke in from its
// full length. Target must be an SVGGeometryElement; the runtime length
// is measured at play time (the compiler passes "length" through as a
// string), so draw-in is WAAPI-only (§4.3).
import { registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export const drawIn: PresetDefinition = {
  name: "draw-in",
  family: "svg",
  description: "Draw an SVG stroke in from its full length.",
  effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
  defaults: { duration: 1200, easing: "ease-in-out" },
};

// Self-registration (spec §15): importing this module registers the
// preset in the core registry, so `animin()` can resolve it by name.
registerPreset("draw-in", drawIn);
