// Animin — the most versatile, most powerful JS/CSS animation library,
// with the smallest gzipped footprint.
//
// v0.1, step 6 (spec §18): triggers (§6) — the seven trigger types
// wired into `animin()` / `sequence()` / `Timeline` via
// `src/triggers.ts`. A config carrying a trigger no longer plays
// immediately: `load` plays at once, `manual` only when the caller
// starts it, and the other five fire on their condition. SVG handling
// beyond play-time measurement (step 7), reduced motion (step 8), and
// presets (step 9) land in later steps; what exists today is the
// foundation they play through: the types, `validate()`, the error
// class, the compiler (§4.3), the primitives table
// (`src/primitives.ts`), and the easing registry (`registerEasing`,
// §9.3).
export const VERSION = "0.1.0";

export {
  __compileCache,
  canonicalJson,
  clearCompileCache,
  compile,
  fnv1aHex,
  keyframeName,
} from "./compile";
export type {
  CompiledAnimation,
  CompiledTiming,
  ResolvePreset,
} from "./compile";
export {
  EASING_VALUES,
  isRegisteredEasing,
  registerEasing,
  resolveEasing,
} from "./easings";
export { AniminError } from "./errors";
export { PRESET_META, PRESET_NAMES } from "./presets";
export type { PresetFamily, PresetMeta, PresetParamKind } from "./presets";
export { PRIMITIVES, TRANSFORM_DEFS } from "./primitives";
export type { PrimitiveDef } from "./primitives";
export { animin, sequence } from "./playback";
export type { Timeline } from "./playback";
export { totalDuration, validate } from "./validate";
export type {
  AniminErrorCode,
  AniminErrorFields,
  AnimationConfig,
  ClipPathValue,
  EasingName,
  FilterValue,
  KeyframeEntry,
  Length,
  PresetDefinition,
  PresetName,
  PrimitiveConfig,
  PrimitiveName,
  PrimitiveValue,
  ScaleValue,
  SequenceConfig,
  StaggerConfig,
  Step,
  TranslateValue,
  TriggerConfig,
  ValidationResult,
} from "./types";
