// Animin — compiler (spec §4.3).
//
// One keyframe representation, two paths. A validated `AnimationConfig`
// compiles to a `CompiledAnimation`: the WAAPI `Keyframe[]` plus timing
// (the JS path, consumed by `animin()` in step 5) and the generated
// `@keyframes` rule text (the declarative path, consumed by the scanner
// and the `.an-*` classes in step 10). Both paths render from the same
// `keyframes` array — there is no second compiler.
//
// Naming is deterministic: `an-<hash>`, the first 6 hex characters of
// the FNV-1a 32-bit hash of the canonical JSON of `{ keyframes, timing }`
// (spec §4.3, §14.3). Same config → same name, on every machine, every
// load. The cache deduplicates by name: two identical configs return
// the same compiled object, and one rule is emitted.
//
// What this step does NOT do: presets are resolved through an injected
// `resolvePreset` (the registry + the 25 definitions land in step 9 —
// the compiler only defines the contract); triggers (step 6), playback
// and `sequence()` (step 5), SVG `transform-origin` handling (§11 —
// that needs the target element, which the compiler never sees; step 5
// applies it), and `scan()` (step 10). `stroke-dashoffset` with
// `from: "length"` compiles through as the string `"length"`: the
// runtime length is measured at play time (step 5, §11), so the
// declarative path can never express it — draw-in is WAAPI-only (§4.3).

import { AniminError, closestMatch } from "./errors";
import { DEFAULT_EASING, resolveEasing } from "./easings";
import { PRESET_META, PRESET_NAMES } from "./presets";
import type {
  AnimationConfig,
  FilterValue,
  KeyframeEntry,
  Length,
  PresetDefinition,
  PrimitiveConfig,
  PrimitiveName,
  PrimitiveValue,
  ScaleValue,
  TranslateValue,
} from "./types";
import { defaultDuration, parseTime } from "./validate";

/** Resolved timing for one animation (spec §4.3). */
export interface CompiledTiming {
  /** Duration in ms (Rule M default applied). */
  duration: number;
  /** Delay in ms before the start. */
  delay: number;
  /** Easing as a CSS value (named easings resolved, raw strings kept). */
  easing: string;
  iterations: number | "infinite";
  direction: "normal" | "reverse" | "alternate" | "alternate-reverse";
  fill: "none" | "forwards" | "backwards" | "both";
}

/**
 * One compiled animation (spec §4.3). `keyframes` is the shared
 * representation: the WAAPI path passes it straight to
 * `element.animate()`, and `cssText` is the same data rendered as a
 * `@keyframes` rule. `variables` are the `--an-*` values (§4.2) to write
 * on the target element — timing variables always, value variables only
 * for primitives the animation actually uses.
 */
export interface CompiledAnimation {
  /** Deterministic name: `an-<hash>` (or `an-<hash>-2` on collision). */
  name: string;
  /** The shared keyframe representation (WAAPI `Keyframe[]`). */
  keyframes: Keyframe[];
  timing: CompiledTiming;
  /** `--an-*` variable values, e.g. `{ "--an-duration": "600ms" }`. */
  variables: Record<string, string>;
  /** The declarative path: `@keyframes <name> { ... }`. */
  cssText: string;
}

/**
 * How the compiler finds a preset definition. The registry lands in
 * step 9 (§9.3); this is the contract it implements: return the
 * definition, or `undefined` when the name is unknown (the compiler
 * then throws `ANIMIN_UNKNOWN_PRESET`, as `validate()` would).
 */
export type ResolvePreset = (
  name: string,
) => PresetDefinition | undefined;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** FNV-1a 32-bit hash, returned as 8 lowercase hex characters. */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Canonical JSON: object keys sorted recursively, arrays in order,
 * `undefined` values dropped — the same value always serialises to the
 * same string, so the hash is stable across machines and loads (§14.3).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const s = JSON.stringify(value);
    return s === undefined ? "null" : s;
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const out: string[] = [];
  for (const k of Object.keys(value as Record<string, unknown>).sort()) {
    const v = (value as Record<string, unknown>)[k];
    if (v !== undefined) out.push(`${JSON.stringify(k)}:${canonicalJson(v)}`);
  }
  return `{${out.join(",")}}`;
}

/** Deterministic keyframe name for a compiled keyframe set (§4.3). */
export function keyframeName(
  keyframes: Keyframe[],
  timing: CompiledTiming,
): string {
  return `an-${fnv1aHex(canonicalJson({ keyframes, timing })).slice(0, 6)}`;
}

/** Short canonical number: integers bare, floats trimmed to 6 decimals. */
const fmt = (n: number): string => {
  const r = Math.round(n * 1e6) / 1e6;
  return String(r === 0 ? 0 : r);
};

/** A CSS length: a number is pixels, a string passes through. */
const len = (v: Length | undefined, fallback: number): string =>
  v === undefined ? `${fallback}px` : typeof v === "number" ? `${fmt(v)}px` : v;

/** Identity value of a primitive (spec §4.1 Rule F). */
function identity(name: PrimitiveName): PrimitiveValue {
  switch (name) {
    case "opacity":
      return 1;
    case "translate":
      return { x: 0, y: 0 };
    case "scale":
      return 1;
    case "rotate":
      return 0;
    case "filter":
      return { blur: 0, brightness: 1 };
    case "clip-path":
      return "inset(0)";
    case "stroke-dashoffset":
      return 0;
  }
}

/**
 * Preset-parameter substitution (the step-9 contract). A definition's
 * effect value that is a bare string naming a parameter — e.g. the
 * translate `y: "distance"` in `fade-up` — is replaced by the param's
 * value: the config override when given, else the definition default.
 * Objects are substituted recursively; every other value passes through.
 * (Wipe `direction` is the exception: it selects an inset, not a scalar,
 * so the definition must resolve it before the compiler sees it — step 9
 * owns that mapping.)
 */
function substitute(value: unknown, params: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    return Object.prototype.hasOwnProperty.call(params, value)
      ? params[value]
      : value;
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = substitute(v, params);
    return out;
  }
  return value;
}

function substitutePrim(
  p: PrimitiveConfig,
  params: Record<string, unknown>,
): PrimitiveConfig {
  const out: PrimitiveConfig = { name: p.name };
  if (p.from !== undefined) {
    out.from = substitute(p.from, params) as PrimitiveValue;
  }
  if (p.to !== undefined) {
    out.to = substitute(p.to, params) as PrimitiveValue;
  }
  if (p.keyframes !== undefined) {
    out.keyframes = p.keyframes.map((e) => {
      if (isRecord(e) && ("value" in e || "offset" in e)) {
        const entry = e as unknown as KeyframeEntry;
        return {
          ...entry,
          value: substitute(entry.value, params) as PrimitiveValue,
        };
      }
      return substitute(e, params) as PrimitiveValue;
    });
  }
  return out;
}

interface ResolvedEffects {
  effects: PrimitiveConfig[];
  /** Merged preset params (defaults, config overrides win). */
  params: Record<string, unknown>;
  /** The preset's default easing, when a preset was resolved. */
  presetEasing?: string;
}

/**
 * Resolve a config to its effects (Rule A: `effects` wins over `preset`).
 * Throws `ANIMIN_UNKNOWN_PRESET` for an unresolvable preset and
 * `ANIMIN_INVALID_CONFIG` when neither `preset` nor `effects` is present
 * — the compiler assumes a valid config, but it never silently invents
 * motion for an unresolvable one.
 */
function resolveEffects(
  cfg: AnimationConfig,
  resolvePreset?: ResolvePreset,
): ResolvedEffects {
  if (Array.isArray(cfg.effects) && cfg.effects.length > 0) {
    return { effects: cfg.effects, params: {} };
  }
  if (typeof cfg.preset === "string") {
    const def = resolvePreset?.(cfg.preset);
    if (def === undefined) {
      const suggestion = closestMatch(cfg.preset, PRESET_NAMES);
      throw new AniminError({
        code: "ANIMIN_UNKNOWN_PRESET",
        field: "preset",
        received: cfg.preset,
        expected: "a known preset name",
        fix: suggestion
          ? `Did you mean "${suggestion}"?`
          : "Use a preset from the §8 catalogue.",
      });
    }
    const meta = PRESET_META[cfg.preset];
    const params: Record<string, unknown> = { ...def.defaults };
    if (meta !== undefined) {
      for (const key of Object.keys(meta[2])) {
        if (key in cfg) params[key] = cfg[key];
      }
    }
    return {
      effects: def.effects.map((p) => substitutePrim(p, params)),
      params,
      presetEasing:
        typeof def.defaults.easing === "string"
          ? def.defaults.easing
          : undefined,
    };
  }
  throw new AniminError({
    code: "ANIMIN_INVALID_CONFIG",
    field: "preset|effects",
    received: undefined,
    expected: 'one of "preset" or "effects"',
    fix: 'Add preset: "fade-up", or effects: [{ name: "opacity", from: 0, to: 1 }].',
  });
}

interface PrimStops {
  name: PrimitiveName;
  stops: Array<{ offset: number; value: PrimitiveValue }>;
}

/** Expand one primitive to its stops, applying mode inversion (Rule M). */
function primStops(p: PrimitiveConfig, inverted: boolean): PrimStops {
  let stops: Array<{ offset: number; value: PrimitiveValue }>;
  if (Array.isArray(p.keyframes) && p.keyframes.length > 0) {
    const n = p.keyframes.length;
    stops = p.keyframes.map((e, i) => {
      if (isRecord(e) && ("value" in e || "offset" in e)) {
        const entry = e as unknown as KeyframeEntry;
        return {
          offset:
            typeof entry.offset === "number" ? entry.offset : i / (n - 1),
          value: entry.value,
        };
      }
      return { offset: i / (n - 1), value: e as PrimitiveValue };
    });
  } else {
    stops = [
      {
        offset: 0,
        value: p.from !== undefined ? p.from : identity(p.name),
      },
      {
        offset: 1,
        value: p.to !== undefined ? p.to : identity(p.name),
      },
    ];
  }
  if (inverted) {
    // Rule M: from ↔ to swap, keyframe arrays reverse (offsets mirror).
    stops = stops
      .map((s) => ({ offset: 1 - s.offset, value: s.value }))
      .reverse();
  }
  return { name: p.name, stops };
}

/** A primitive's value at an offset: the last stop at or before it. */
function valueAt(
  stops: Array<{ offset: number; value: PrimitiveValue }>,
  offset: number,
): PrimitiveValue {
  let value = stops[0].value;
  for (const s of stops) {
    if (s.offset <= offset) value = s.value;
    else break;
  }
  return value;
}

/**
 * Render one primitive's value at a stop as CSS property values.
 * Transform primitives share one `transform` property, in the locked
 * order translate → rotate → scale (§4.1) — authors cannot reorder.
 */
function primProps(
  name: PrimitiveName,
  value: PrimitiveValue,
): Record<string, string | number> {
  switch (name) {
    case "opacity":
      return { opacity: value as number };
    case "translate": {
      const t = value as TranslateValue;
      return {
        __translate: `translate(${len(t.x, 0)}, ${len(t.y, 0)})`,
      };
    }
    case "scale": {
      if (typeof value === "number") return { __scale: `scale(${fmt(value)})` };
      const s = value as ScaleValue;
      return { __scale: `scale(${fmt(s.x ?? 1)}, ${fmt(s.y ?? 1)})` };
    }
    case "rotate":
      return {
        __rotate:
          typeof value === "number"
            ? `rotate(${fmt(value)}deg)`
            : `rotate(${value})`,
      };
    case "filter": {
      const f = value as FilterValue;
      return {
        filter: `blur(${len(f.blur, 0)}) brightness(${fmt(f.brightness ?? 1)})`,
      };
    }
    case "clip-path":
      return { clipPath: value as string };
    case "stroke-dashoffset":
      // "length" passes through as the string: the runtime length is
      // measured at play time (step 5, §11); the declarative path can
      // never express it, so draw-in is WAAPI-only (§4.3).
      return { strokeDashoffset: value as number | string };
  }
}

/** Merge per-primitive stops into one shared keyframe set (§4.1). */
function mergeStops(prims: PrimStops[]): Keyframe[] {
  const offsets = [
    ...new Set(prims.flatMap((p) => p.stops.map((s) => s.offset))),
  ].sort((a, b) => a - b);
  return offsets.map((offset) => {
    const kf: Record<string, string | number> = { offset };
    const parts: Record<string, string> = {};
    for (const p of prims) {
      const props = primProps(p.name, valueAt(p.stops, offset));
      for (const [k, v] of Object.entries(props)) {
        if (k.startsWith("__")) parts[k] = v as string;
        else kf[k] = v;
      }
    }
    // Locked transform order: translate, then rotate, then scale (§4.1).
    const transform = ["__translate", "__rotate", "__scale"]
      .map((k) => parts[k])
      .filter((s) => s !== undefined)
      .join(" ");
    if (transform !== "") kf.transform = transform;
    return kf as Keyframe;
  });
}

/**
 * Render a property value for the CSS text. At the `from` stop (offset 0)
 * the value variables (§4.2) are referenced with the literal as fallback,
 * so retuning in plain CSS works without re-compiling; every other stop
 * carries the literal. Properties with no table variable stay literal.
 */
function cssValue(
  prop: string,
  literal: string,
  fromStop: boolean,
): string {
  if (!fromStop) return literal;
  switch (prop) {
    case "transform":
      return literal
        .replace(
          /translate\(([^,]+), ([^)]+)\)/,
          (_, x: string, y: string) =>
            `translate(var(--an-x, ${x}), var(--an-y, ${y}))`,
        )
        .replace(
          /rotate\(([^)]+)\)/,
          (_, a: string) => `rotate(var(--an-rotate, ${a}))`,
        )
        .replace(
          /scale\(([^)]+)\)/,
          (_, s: string) => `scale(var(--an-scale, ${s}))`,
        );
    case "filter":
      return literal.replace(
        /blur\(([^)]+)\)/,
        (_, b: string) => `blur(var(--an-blur, ${b}))`,
      );
    case "clip-path":
      return `var(--an-clip, ${literal})`;
    case "stroke-dashoffset":
      return `var(--an-dash, ${literal})`;
    default:
      return literal;
  }
}

/** `strokeDashoffset` (WAAPI) → `stroke-dashoffset` (CSS), etc. */
const cssProp = (prop: string): string =>
  prop === "clipPath"
    ? "clip-path"
    : prop === "strokeDashoffset"
      ? "stroke-dashoffset"
      : prop;

/** An offset as a percentage, trimmed (`0%`, `50%`, `33.333%`). */
const pct = (offset: number): string => {
  const p = Math.round(offset * 100000) / 1000;
  return String(p === 0 ? 0 : p);
};

/** Render the shared keyframe set as one `@keyframes` rule (§4.3). */
function renderCssText(name: string, keyframes: Keyframe[]): string {
  const stops = keyframes.map((kf) => {
    const fromStop = kf.offset === 0;
    const body = Object.entries(kf)
      .filter(([k]) => k !== "offset" && k !== "easing")
      .map(([k, v]) => {
        // cssValue matches on the CSS property name (clip-path,
        // stroke-dashoffset), not the WAAPI camelCase key.
        const prop = cssProp(k);
        return `${prop}:${cssValue(prop, String(v), fromStop)}`;
      })
      .join(";");
    return `${pct(kf.offset as number)}%{${body}}`;
  });
  return `@keyframes ${name}{${stops.join("")}}`;
}

/** `--an-*` variables for a compiled animation (§4.2). */
function buildVariables(
  prims: PrimStops[],
  timing: CompiledTiming,
  params: Record<string, unknown>,
): Record<string, string> {
  const vars: Record<string, string> = {
    "--an-duration": `${timing.duration}ms`,
    "--an-delay": `${timing.delay}ms`,
    "--an-easing": timing.easing,
    "--an-iterations":
      timing.iterations === "infinite"
        ? "infinite"
        : String(timing.iterations),
  };
  for (const p of prims) {
    const from = valueAt(p.stops, 0);
    switch (p.name) {
      case "translate": {
        const t = from as TranslateValue;
        vars["--an-x"] = len(t.x, 0);
        vars["--an-y"] = len(t.y, 0);
        break;
      }
      case "scale":
        vars["--an-scale"] =
          typeof from === "number"
            ? fmt(from)
            : `${fmt((from as ScaleValue).x ?? 1)} ${fmt((from as ScaleValue).y ?? 1)}`;
        break;
      case "rotate":
        vars["--an-rotate"] =
          typeof from === "number" ? `${fmt(from)}deg` : String(from);
        break;
      case "filter":
        vars["--an-blur"] = len((from as FilterValue).blur, 0);
        break;
      case "clip-path":
        vars["--an-clip"] = String(from);
        break;
      case "stroke-dashoffset":
        vars["--an-dash"] = String(from);
        break;
    }
  }
  if (params.distance !== undefined) {
    vars["--an-distance"] = len(params.distance as Length, 0);
  }
  return vars;
}

interface CacheEntry {
  compiled: CompiledAnimation;
  canonical: string;
}

/**
 * The keyframe cache (spec §4.3): one compiled object per keyframe set,
 * keyed by name. Identical configs return the same object — dedup is by
 * identity, not by re-comparison. Test-only: the map itself is exported
 * as `__compileCache` so a collision can be staged in tests (see below).
 */
const cache = new Map<string, CacheEntry>();
export const __compileCache = cache;

/** Warnings already emitted for a colliding base name (one per name). */
const warnedCollisions = new Set<string>();

/** Empty the keyframe cache (tests; a fresh page load starts empty). */
export function clearCompileCache(): void {
  cache.clear();
  warnedCollisions.clear();
}

/**
 * Compile a validated config to a `CompiledAnimation` (spec §4.3).
 * Assumes the config passed `validate()` — the compiler trusts valid
 * input and resolves timing with the same functions the validator uses
 * (`defaultDuration`, `parseTime`), so the two can never disagree.
 * Presets resolve through `resolvePreset` (step 9's registry contract);
 * without a resolver, any preset throws `ANIMIN_UNKNOWN_PRESET`.
 */
export function compile(
  config: AnimationConfig,
  resolvePreset?: ResolvePreset,
): CompiledAnimation {
  const { effects, params, presetEasing } = resolveEffects(
    config,
    resolvePreset,
  );

  // Rule M: `mode` inverts at compile time. The preset's natural
  // direction (or "in" for custom effects) is the un-inverted one;
  // direction-neutral presets (natural `null`) ignore `mode`.
  const meta =
    typeof config.preset === "string"
      ? PRESET_META[config.preset]
      : undefined;
  const natural = meta !== undefined ? meta[0] : "in";
  const inverted =
    natural !== null &&
    config.mode !== undefined &&
    config.mode !== natural;

  const prims = effects.map((p) => primStops(p, inverted));
  const keyframes = mergeStops(prims);

  const timing: CompiledTiming = {
    duration: parseTime(config.duration) ?? defaultDuration(config),
    delay: parseTime(config.delay) ?? 0,
    easing: resolveEasing(
      config.easing ?? presetEasing ?? DEFAULT_EASING,
    ),
    iterations: config.iterations ?? 1,
    direction: config.direction ?? "normal",
    fill: config.fill ?? "both",
  };

  const variables = buildVariables(prims, timing, params);

  // Deterministic naming + dedup (§4.3): same canonical keyframe set →
  // same name → the cached object. On a hash collision the name takes
  // a `-2`, `-3`, … suffix and the collision is a warning, not an error.
  const canonical = canonicalJson({ keyframes, timing });
  const baseName = keyframeName(keyframes, timing);
  let name = baseName;
  const existing = cache.get(name);
  if (existing !== undefined) {
    if (existing.canonical === canonical) return existing.compiled;
    let n = 2;
    while (true) {
      name = `${baseName}-${n}`;
      const hit = cache.get(name);
      if (hit === undefined) break;
      if (hit.canonical === canonical) return hit.compiled;
      n++;
    }
    if (!warnedCollisions.has(baseName)) {
      warnedCollisions.add(baseName);
      console.warn(
        `Animin: keyframe name collision for ${baseName} — using ${name}.`,
      );
    }
  }
  const compiled: CompiledAnimation = {
    name,
    keyframes,
    timing,
    variables,
    cssText: renderCssText(name, keyframes),
  };
  cache.set(name, { compiled, canonical });
  return compiled;
}
