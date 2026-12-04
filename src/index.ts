// Animin — the most versatile, most powerful JS/CSS animation library,
// with the smallest gzipped footprint.
//
// v0.1, step 3 (spec §18): the compiler (§4.3). The `animin()` runtime,
// primitives, and presets land in later steps; what exists today is the
// foundation they compile from: the types, `validate()`, the error class,
// the total-duration math, and now `compile()` — validated config in,
// one shared keyframe representation out (WAAPI keyframes + generated
// `@keyframes` text), with deterministic `an-<hash>` naming and a
// deduping cache.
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
export { EASING_VALUES, resolveEasing } from "./easings";
export { AniminError } from "./errors";
export { PRESET_META, PRESET_NAMES } from "./presets";
export type { PresetFamily, PresetMeta, PresetParamKind } from "./presets";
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
