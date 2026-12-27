// Animin — the most versatile, most powerful JS/CSS animation library,
// with the smallest gzipped footprint.
//
// v0.1, step 10 (spec §18): attribute + CSS surfaces (§10) —
// `scan()` (`src/scan.ts`) wires `data-animin-*` attributes and
// `.an-<preset>` classes through the one compiler, and the generated
// stylesheet carries each rule's reduced-motion variant. The core
// bundle carries the registry but not the catalogue data (spec §13):
// importing a preset is what registers it, so `animin()` resolves
// preset names only after the presets entry — or an individual preset
// module — has been imported. What exists today is the foundation the
// presets play through: the types, `validate()`, the error class, the
// compiler (§4.3), the primitives table (`src/primitives.ts`), and the
// easing registry (`registerEasing`, §9.3).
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
export { PRESET_DEFAULTS, PRESET_META, PRESET_NAMES } from "./preset-meta";
export type { PresetDefaults } from "./preset-meta";
export type { PresetFamily, PresetMeta, PresetParamKind } from "./preset-meta";
export { PRIMITIVES, TRANSFORM_DEFS } from "./primitives";
export type { PrimitiveDef } from "./primitives";
export {
  isRegisteredPreset,
  preset,
  registerPreset,
  resolvePreset,
} from "./registry";
export { animin, sequence } from "./playback";
export type { Timeline } from "./playback";
export { coverflow } from "./coverflow";
export type { CoverflowHandle, CoverflowOptions } from "./coverflow";
export { scan } from "./scan";
export { parseEffect, stringifyEffect } from "./effect-string";
export { totalDuration } from "./timing";
export { validate } from "./validate";
export type {
  AniminErrorCode,
  AniminErrorFields,
  AnimationConfig,
  ClipPathValue,
  EasingName,
  FilterValue,
  KeyframeEntry,
  Length,
  MaskValue,
  NinePoint,
  PresetDefinition,
  PresetName,
  PrimitiveConfig,
  PrimitiveName,
  PrimitiveValue,
  ScaleValue,
  SequenceConfig,
  StaggerConfig,
  Step,
  TiltValue,
  TravelDirection,
  TranslateValue,
  TriggerConfig,
  ValidationResult,
} from "./types";
