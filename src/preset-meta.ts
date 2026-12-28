// Preset catalogue metadata (spec §8) — data, not code.
//
// This step ships the metadata `validate()` needs: names, natural
// directions, default durations, and named parameters. The preset
// *definitions* (effects + defaults, §8) land in step 9 with the registry;
// they are built on top of this table, not beside it, so the name list
// can never drift between validation and the catalogue. Family grouping
// (enter/exit/emphasis/loop/svg) is catalogue data for the step-9
// definitions and the demo gallery, not validation data, so it lives
// there — the core table carries only what `validate()` and
// `totalDuration()` need (spec §13: catalogue data is excluded from the
// core budget).
//
// One row per preset, as a labeled tuple:
//   [natural, defaultDuration, params]
// `natural` is the preset's natural direction; null = direction-neutral
// (`mode` rejected, #120). Durations are spec §8 shared + per-preset defaults.
//
// Param kinds (short codes — the table is read by `checkParam` only):
//   len — a CSS length (Rule H)
//   pos — a number > 0
//   nnl — a length ≥ 0
//   time — a time value, 0–60000 ms (Rule B)
//   e8  — travel direction: eight nine-point codes or edge words (#155)
//   e2  — one of "left" | "right"
//   ang — degrees, -180–180 (page-turn angle, #110)
//   per — perspective px > 0 (page-turn, #110)
//   dep — depth px, -2000–2000 (page-turn, #110)
//   r01 — a finite number, 0–1 (gradient-fade softness, #146)
export type PresetFamily = "enter" | "exit" | "emphasis" | "loop" | "svg";
export type PresetParamKind =
  | "len"
  | "pos"
  | "nnl"
  | "time"
  | "e8"
  | "e2"
  | "ang"
  | "per"
  | "dep"
  | "r01";

export type PresetMeta = readonly [
  natural: "enter" | "exit" | null,
  defaultDuration: number,
  params: Record<string, PresetParamKind>,
];

export const PRESET_META: Record<string, PresetMeta> = {
  // Enter/exit cores (natural `enter`, 600; Rule M `exit` is 400) — #150:
  // name is the motion shape, Mode is Enter/Exit, direction is travel.
  fade: ["enter", 600, { direction: "e8", distance: "len" }],
  zoom: ["enter", 600, { scale: "pos" }],
  blur: ["enter", 600, { blur: "nnl" }],
  wipe: ["enter", 600, { direction: "e8" }],
  // Gradient-fade (#146): stationary travelling mask front.
  "gradient-fade": ["enter", 600, { direction: "e8", softness: "r01" }],
  // Page-turn (#110): natural `enter` (600); Rule M `exit` is 400.
  "page-turn": [
    "enter",
    600,
    { direction: "e2", angle: "ang", perspective: "per", depth: "dep" },
  ],
  // Emphasis (duration 500, easing smooth)
  pulse: [null, 500, {}],
  shake: [null, 500, { direction: "e8", distance: "len" }],
  bounce: [null, 500, { direction: "e8", distance: "len" }],
  wiggle: [null, 500, {}],
  heartbeat: [null, 700, {}],
  // Loop (iterations infinite unless stated)
  float: [null, 3000, { direction: "e8", distance: "len" }],
  spin: [null, 2000, { direction: "e2" }],
  marquee: [null, 8000, {}],
  "ken-burns": [null, 12000, { scale: "pos" }],
  // SVG
  "draw-in": ["enter", 1200, {}],
  // Assemble is a sequence over the target's children (spec §8.5, §11):
  // its real duration is computed by the scheduler once the children are
  // known, so the 600 here is the one-child floor used by totalDuration().
  assemble: [null, 600, { gap: "time", distance: "len" }],
};

/**
 * Removed in the 27 → 17 consolidation (#150): exact replacement
 * config for each deleted name, named in unknown-preset errors.
 * No aliases — this table is the migration path.
 */
export const REMOVED_PRESETS: Record<string, string> = {
  "fade-up": 'preset: "fade", direction: "top"',
  "fade-down": 'preset: "fade", direction: "bottom"',
  "fade-left": 'preset: "fade", direction: "left"',
  "fade-right": 'preset: "fade", direction: "right"',
  "fade-out": 'preset: "fade", mode: "exit"',
  "rise-out": 'preset: "fade", mode: "exit", direction: "top"',
  "slide-out":
    'preset: "fade", mode: "exit", direction: "left", distance: 64',
  "zoom-in": 'preset: "zoom"',
  "zoom-out": 'preset: "zoom", mode: "exit"',
  "blur-in": 'preset: "blur"',
  "blur-out": 'preset: "blur", mode: "exit"',
  "wipe-in": 'preset: "wipe"',
  "wipe-out": 'preset: "wipe", mode: "exit"',
};

export const PRESET_NAMES = Object.keys(PRESET_META);

/**
 * Smart defaults per preset (#156): the value every omitted option
 * takes — valid for that preset and renders as designed. The
 * canonical effect-ID serializer omits options equal to these; the
 * defaults table in docs/presets.md + presets.json publishes them.
 * Duration lives in PRESET_META (Rule M adjusts it by mode); delay 0,
 * origin mc, fill both, interrupt cancel, reducedMotion auto are the
 * shared defaults for every preset.
 */
export interface PresetDefaults {
  easing: string;
  repeat?: number | "forever";
  swing?: boolean;
  [param: string]: unknown;
}
export const PRESET_DEFAULTS: Record<string, PresetDefaults> = {
  fade: { easing: "smooth" },
  zoom: { easing: "smooth", scale: 0.8 },
  blur: { easing: "smooth", blur: 8 },
  wipe: { easing: "smooth", direction: "bottom" },
  "gradient-fade": { easing: "smooth", direction: "bottom", softness: 0.35 },
  "page-turn": { easing: "smooth", direction: "left", angle: 90, perspective: 1000, depth: 0 },
  pulse: { easing: "smooth", repeat: 2 },
  shake: { easing: "smooth", direction: "left", distance: 8 },
  bounce: { easing: "smooth", direction: "top", distance: 12 },
  wiggle: { easing: "smooth" },
  heartbeat: { easing: "smooth" },
  float: { easing: "ease-in-out", direction: "top", distance: 10, repeat: "forever", swing: true },
  spin: { easing: "linear", direction: "right", repeat: "forever" },
  marquee: { easing: "linear", repeat: "forever" },
  "ken-burns": { easing: "ease-in-out", scale: 1.15, repeat: "forever", swing: true },
  "draw-in": { easing: "ease-in-out" },
  assemble: { easing: "smooth", gap: 80, distance: 24 },
};
