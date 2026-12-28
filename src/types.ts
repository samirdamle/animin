// Animin — config schema types (spec §3, §9.5).
//
// One schema, three spellings (JS object, HTML attributes, JSON document).
// The JS object is canonical. A config is always JSON-able: no functions,
// no class instances, no DOM references inside the config itself.
import type { PresetFamily } from "./preset-meta";

/** A CSS length: a number is pixels; a string is any CSS length. */
export type Length = number | string;

/** The nine primitives (spec §4; `tilt` #108, `mask` #146). */
export type PrimitiveName =
  | "opacity"
  | "translate"
  | "scale"
  | "rotate"
  | "filter"
  | "clip-path"
  | "stroke-dashoffset"
  | "tilt"
  | "mask";

/** The 17 core presets (spec §8, #150). `(string & {})` keeps autocomplete for
 *  the known names while still accepting registered custom names. */
export type PresetName =
  | "fade"
  | "zoom"
  | "blur"
  | "wipe"
  | "gradient-fade"
  | "page-turn"
  | "pulse"
  | "shake"
  | "bounce"
  | "wiggle"
  | "heartbeat"
  | "float"
  | "spin"
  | "marquee"
  | "ken-burns"
  | "draw-in"
  | "assemble"
  | (string & {});

/** The built-in easings (spec §7). Custom registered names are accepted
 *  at runtime; the JSON Schema lists only the built-ins. */
export type EasingName =
  | "linear"
  | "ease"
  | "ease-in"
  | "ease-out"
  | "ease-in-out"
  | "smooth"
  | "overshoot"
  | (string & {});

export interface TranslateValue {
  x?: Length;
  y?: Length;
}

export interface ScaleValue {
  x?: number;
  y?: number;
}

/** 3D tilt value (spec §4.1, #108): rotateX/rotateY degrees,
 *  perspective px, depth = translateZ px (negative = away). */
export interface TiltValue {
  x?: number;
  y?: number;
  perspective?: number;
  depth?: number;
}

export interface FilterValue {
  blur?: Length;
  brightness?: number;
}

/**
 * Clip-path value. `from` / `to` are the inset strings themselves —
 * the primitive's `from`/`to` fields carry them, so there is no nested
 * `from` inside `from` (spec §4.1's `{ shape, from, to }` notation read
 * as the from/to pair plus the shape constraint, not a nested object).
 */
export interface ClipPathValue {
  shape: "inset" | "polygon";
  from: string;
  to: string;
  direction?: TravelDirection;
}

/** Nine-point grid code (#155): tl tc tr / ml mc mr / bl bc br. */
export type NinePoint =
  | "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";

/** Travel toward a point: eight codes (mc = no travel) or an edge word. */
export type TravelDirection =
  | Exclude<NinePoint, "mc">
  | "top" | "bottom" | "left" | "right";

/**
 * Mask value (spec §4.1, #146): a soft travelling fade front.
 * `direction` names travel (`"bottom"` = front moves top → bottom,
 * revealing behind it; default `"bottom"`), `softness` 0–1 is the
 * feather width as a fraction of the element (default 0.35), `at`
 * 0–1 is the front's progress (default 1, fully revealed), and
 * `hide` removes behind the front instead of revealing (the Exit
 * form, Rule M).
 */
export interface MaskValue {
  direction?: TravelDirection;
  softness?: number;
  at?: number;
  hide?: boolean;
}

export type PrimitiveValue =
  | number
  | string
  | TranslateValue
  | ScaleValue
  | FilterValue
  | ClipPathValue
  | TiltValue
  | MaskValue;

export interface KeyframeEntry {
  value: PrimitiveValue;
  offset: number;
}

/** One primitive motion (spec §3.2). */
export interface PrimitiveConfig {
  name: PrimitiveName;
  from?: PrimitiveValue;
  to?: PrimitiveValue;
  keyframes?: Array<PrimitiveValue | KeyframeEntry>;
}

/** Trigger config (spec §6). Only the params for the chosen `type` apply. */
export interface TriggerConfig {
  type: "load" | "in-view" | "hover" | "focus" | "click" | "event" | "manual";
  threshold?: number;
  rootMargin?: string;
  once?: boolean;
  reverse?: boolean;
  name?: string;
  target?: "self" | "document";
}

/** A single animation (spec §3.1). */
export interface AnimationConfig {
  preset?: PresetName;
  effects?: PrimitiveConfig[];
  duration?: number | string;
  delay?: number | string;
  easing?: EasingName | string;
  /** Rule N: a nine-point origin code (#155, e.g. "br" = bottom-right;
   *  default "mc") or a CSS `transform-origin` value, overriding the
   *  SVG centre / fill-box default (§11) or the HTML browser default. */
  origin?: NinePoint | (string & {});
  /** Total plays (#156): 1 = once (default unless preset states one),
   *  fractional stops mid-leg, "forever" loops. Replaces iterations. */
  repeat?: number | "forever";
  /** Swing back 100%→0% each leg (#156); default false = loop
   *  jump-restart. Compiles to direction alternate/normal. */
  swing?: boolean;
  /** Spatial travel direction only (#155/#156) — playback direction
   *  values were removed; use swing. */
  direction?: TravelDirection;
  fill?: "none" | "forwards" | "backwards" | "both";
  trigger?: TriggerConfig;
  /** Rule M: inverts the preset/effects at compile time (spec §3.1);
   *  rejected on direction-neutral presets (#120). */
  mode?: "enter" | "exit";
  interrupt?: "cancel" | "finish";
  reducedMotion?: "auto" | "opacity" | "instant" | "off";
  target?: string | string[];
  /**
   * Preset parameters (spec §3.1 Rule E): plain fields on the same object,
   * e.g. `distance` for directional `fade`. Only the current preset's named
   * parameters are allowed — anything else fails validation.
   */
  [param: string]: unknown;
}

export interface StaggerConfig {
  gap?: number | string;
  from?: "first" | "last" | "center" | "edges";
}

/** One step of a sequence (spec §3.3). */
export interface Step {
  target?: string | string[];
  config: AnimationConfig | SequenceConfig;
  at?: number | string;
}

/** A sequence / timeline config (spec §3.3). */
export interface SequenceConfig {
  steps: Step[];
  mode?: "serial" | "parallel";
  stagger?: StaggerConfig;
  trigger?: TriggerConfig;
}

/** A preset definition — data, not code (spec §8, §9.5). Filled in step 9. */
export interface PresetDefinition {
  name: string;
  effects: PrimitiveConfig[];
  defaults: { duration: number; easing: EasingName; [param: string]: unknown };
  /**
   * Catalogue data for the demo gallery and `presets.json` (§8, §14.5):
   * the family the preset belongs to and a one-line description. Not
   * validation data — `validate()` never reads these.
   */
  family?: PresetFamily;
  description?: string;
}

export type AniminErrorCode =
  | "ANIMIN_INVALID_CONFIG"
  | "ANIMIN_UNKNOWN_PRESET"
  | "ANIMIN_UNKNOWN_TARGET"
  | "ANIMIN_UNSUPPORTED";

/** One validation failure (spec §3.4). */
export interface AniminErrorFields {
  code: AniminErrorCode;
  /** Dotted path, e.g. "steps[1].config.duration". */
  field: string;
  /** JSON-able rendering of the bad value. */
  received: unknown;
  /** What was expected, e.g. "a number of ms, 0–60000". */
  expected: string;
  /** The concrete correction, e.g. "Use duration: 600." */
  fix: string;
}

/** The result of `validate()` — pure, never throws (spec §3.4). */
export interface ValidationResult {
  valid: boolean;
  errors: import("./errors").AniminError[];
}
