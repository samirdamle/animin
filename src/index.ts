// Animin — the most versatile, most powerful JS/CSS animation library,
// with the smallest gzipped footprint.
//
// v0.1, step 2 (spec §18): config schema + validation. The `animin()`
// runtime, compiler, primitives, and presets land in later steps;
// what exists today is the foundation they compile from: the types,
// `validate()`, the error class, and the total-duration math.
export const VERSION = "0.1.0";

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
