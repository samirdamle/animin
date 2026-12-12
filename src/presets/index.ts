// Animin — preset catalogue entry (spec §8, §15).
//
// Each preset is its own module, re-exported here. Importing one preset
// from this entry must not pull in the catalogue: bundlers drop the
// unused re-exports (and their modules) — `sideEffects: false` plus one
// module per preset is the whole mechanism, and the probe in
// `scripts/probe-presets.mjs` measures it on every PR.
//
// Every preset module self-registers on import, so importing a preset
// is what makes `animin()` resolve it by name. Importing the whole
// entry registers all 27; importing one registers one.
//
// `PRESETS` is the catalogue in §8 order (enter, exit, emphasis, loop,
// SVG) — the demo gallery and `presets.json` read it, never a second
// hand-maintained list.
import { fade } from "./fade";
import { fadeUp } from "./fade-up";
import { fadeDown } from "./fade-down";
import { fadeLeft } from "./fade-left";
import { fadeRight } from "./fade-right";
import { zoomIn } from "./zoom-in";
import { blurIn } from "./blur-in";
import { wipeIn } from "./wipe-in";
import { gradientFade } from "./gradient-fade";
import { pageTurn } from "./page-turn";
import { fadeOut } from "./fade-out";
import { riseOut } from "./rise-out";
import { slideOut } from "./slide-out";
import { zoomOut } from "./zoom-out";
import { blurOut } from "./blur-out";
import { wipeOut } from "./wipe-out";
import { pulse } from "./pulse";
import { shake } from "./shake";
import { bounce } from "./bounce";
import { wiggle } from "./wiggle";
import { heartbeat } from "./heartbeat";
import { float } from "./float";
import { spin } from "./spin";
import { marquee } from "./marquee";
import { kenBurns } from "./ken-burns";
import { drawIn } from "./draw-in";
import { assemble } from "./assemble";
import type { PresetDefinition } from "../types";

export {
  assemble,
  blurIn,
  blurOut,
  bounce,
  drawIn,
  fade,
  fadeDown,
  fadeLeft,
  fadeOut,
  fadeRight,
  fadeUp,
  float,
  gradientFade,
  heartbeat,
  kenBurns,
  marquee,
  pageTurn,
  pulse,
  riseOut,
  shake,
  slideOut,
  spin,
  wiggle,
  wipeIn,
  wipeOut,
  zoomIn,
  zoomOut,
};

/** The §8 catalogue in order — one list, read by the gallery and the generator. */
export const PRESETS: PresetDefinition[] = [
  fade,
  fadeUp,
  fadeDown,
  fadeLeft,
  fadeRight,
  zoomIn,
  blurIn,
  wipeIn,
  gradientFade,
  pageTurn,
  fadeOut,
  riseOut,
  slideOut,
  zoomOut,
  blurOut,
  wipeOut,
  pulse,
  shake,
  bounce,
  wiggle,
  heartbeat,
  float,
  spin,
  marquee,
  kenBurns,
  drawIn,
  assemble,
];

// Registry functions, re-exported so preset consumers have one import.
export { isRegisteredPreset, preset, registerPreset } from "../registry";
export type { ResolvePreset } from "../compile";
