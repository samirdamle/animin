// Animin — preset catalogue entry (spec §8, §15).
//
// Each preset is its own module, re-exported here. Importing one preset
// from this entry must not pull in the catalogue: bundlers drop the
// unused re-exports (and their modules) — `sideEffects: false` plus one
// module per preset is the whole mechanism, and the probe in
// `scripts/probe-presets.mjs` measures it on every PR.
//
// Every preset module self-registers on import, so importing a preset
// by name is what makes `animin()` resolve it. A bare side-effect
// import of this entry does NOT survive bundling: the package declares
// `sideEffects: false`, so bundlers drop it and nothing registers
// (#171). Registering the whole catalogue is explicit:
// `registerAllPresets()` — a used value no bundler can drop.
//
// `PRESETS` is the catalogue in §8 order (enter/exit cores, emphasis,
// loop, SVG) — the demo gallery and `presets.json` read it, never a
// second hand-maintained list. 17 core presets since #150: Enter/Exit
// is `mode`, direction is a parameter, not part of the name.
import { fade } from "./fade";
import { zoom } from "./zoom";
import { blur } from "./blur";
import { wipe } from "./wipe";
import { gradientFade } from "./gradient-fade";
import { pageTurn } from "./page-turn";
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
import { isRegisteredPreset, registerPreset } from "../registry";
import type { PresetDefinition } from "../types";

export {
  assemble,
  blur,
  bounce,
  drawIn,
  fade,
  float,
  gradientFade,
  heartbeat,
  kenBurns,
  marquee,
  pageTurn,
  pulse,
  shake,
  spin,
  wiggle,
  wipe,
  zoom,
};

/** The §8 catalogue in order — one list, read by the gallery and the generator. */
export const PRESETS: PresetDefinition[] = [
  fade,
  zoom,
  blur,
  wipe,
  gradientFade,
  pageTurn,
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

/**
 * Register all 17 built-in presets so `animin()` / `scan()` resolve
 * them by name (#171). Idempotent: presets already registered (by a
 * named import, or a previous call) are skipped, never re-registered.
 * This explicit call replaces the bare side-effect import, which
 * bundlers honouring `sideEffects: false` silently drop.
 */
export function registerAllPresets(): void {
  for (const def of PRESETS) {
    if (!isRegisteredPreset(def.name)) registerPreset(def.name, def);
  }
}

// Registry functions, re-exported so preset consumers have one import.
export { isRegisteredPreset, preset, registerPreset } from "../registry";
export type { ResolvePreset } from "../compile";
