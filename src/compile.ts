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
// What this step does NOT do: triggers (step 6), playback and
// `sequence()` (step 5), SVG `transform-origin` handling (§11 — that
// needs the target element, which the compiler never sees; the
// target-effect module, `src/target.ts` (#143), applies it), and
// `scan()` (step 10). `stroke-dashoffset` with
// `from: "length"` compiles through as the string `"length"`: the
// runtime length is measured at play time (target-effect module,
// §11), so the declarative path can never express it — draw-in is
// WAAPI-only (§4.3).
//
// Presets resolve through the injected `resolvePreset` (the registry,
// step 9 — `src/registry.ts`, with the 17 definitions in
// `src/presets/`). The compiler never imports the catalogue itself:
// the data stays out of the core bundle (spec §13). Without a
// resolver, any preset throws `ANIMIN_UNKNOWN_PRESET`.

import { AniminError, closestMatch } from "./errors";
import { DEFAULT_EASING, resolveEasing } from "./easings";
import { PRESET_META, PRESET_NAMES, REMOVED_PRESETS } from "./preset-meta";
import {
  PRIMITIVES,
  TRANSFORM_DEFS,
  cssProperty,
  len,
  maskProps,
  primitiveByCss,
  renderTiltTransform,
} from "./primitives";
import type {
  AnimationConfig,
  KeyframeEntry,
  Length,
  MaskValue,
  PresetDefinition,
  PrimitiveConfig,
  PrimitiveName,
  PrimitiveValue,
  TiltValue,
  TranslateValue,
} from "./types";
import { defaultDuration, degraded, parseTime } from "./timing";
import { originCss } from "./nine";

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
  /**
   * Effective transform origin: the config's explicit origin (§3.1
   * Rule N) when given, else a preset-declared origin (page-turn's
   * hinge, #110). The declarative
   * path (step 10's scanner) reads it to set `transform-origin` on the
   * target, exactly as playback does for the WAAPI path. It is part of
   * the cache key, so two configs differing only in origin compile to
   * different names — the keyframe text alone cannot tell them apart.
   */
  origin?: string;
}

/**
 * How the compiler finds a preset definition. The registry lands in
 * step 9 (§9.3); this is the contract it implements: return the
 * definition, or `undefined` when the name is unknown (the compiler
 * then throws `ANIMIN_UNKNOWN_PRESET`, as `validate()` would). The
 * optional `config` lets direction presets (fade, wipe)
 * resolve their edge before the compiler sees the definition —
 * resolvers that ignore it still work.
 */
export type ResolvePreset = (
  name: string,
  config?: AnimationConfig,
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

/**
 * The OS reduced-motion preference, read at run time (§12, §9.4) —
 * never at import time, so a mid-session OS toggle applies to the next
 * animation. `matchMedia` is absent in non-browser runtimes (jsdom has
 * none): no probe, no degradation. Exported for tests; the public
 * surface stays minimal (§9).
 */
export function prefersReducedMotion(): boolean {
  try {
    if (typeof matchMedia !== "function") return false;
    return matchMedia("(prefers-reduced-motion: reduce)").matches === true;
  } catch {
    return false;
  }
}

/** Preset-parameter substitution (the step-9 contract). A definition's
 * effect value that is a bare string naming a parameter — e.g. the
 * translate `y: "distance"` in directional `fade` — is replaced by the param's
 * value: the config override when given, else the definition default.
 * A leading `-` negates the param (`"-distance"` in `directional fade` and
 * `fade Exit direction top`): numbers negate arithmetically, CSS lengths negate as
 * `calc(-1 * <value>)` — a length string cannot be negated any other
 * way. Objects are substituted recursively; every other value passes
 * through.
 * (Wipe `direction` is the exception: it selects an inset, not a scalar,
 * so the definition must resolve it before the compiler sees it — step 9
 * owns that mapping, in the registry.)
 */
function substitute(value: unknown, params: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    if (Object.prototype.hasOwnProperty.call(params, value)) {
      return params[value];
    }
    if (
      value.startsWith("-") &&
      Object.prototype.hasOwnProperty.call(params, value.slice(1))
    ) {
      const v = params[value.slice(1)];
      if (typeof v === "number") return -v;
      if (typeof v === "string") return `calc(-1 * ${v})`;
    }
    return value;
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
  /** The preset's default iterations, when it sets one (loop/emphasis). */
  presetIterations?: number | "infinite";
  /**
   * The preset's default playback direction, when it sets a *timing*
   * direction (`alternate` for float/ken-burns). A direction *parameter*
   * (fade/wipe edges) is not a timing direction and never lands
   * here — the registry resolves it, and the timing direction stays
   * `normal` unless the config sets one.
   */
  presetDirection?: "normal" | "reverse" | "alternate" | "alternate-reverse";
  /**
   * The preset's declared default duration, when it sets one. Built-ins
   * never need it — their duration comes from the validation table via
   * `defaultDuration` (Rule M) — but a preset registered at runtime has
   * no table row, so its declared duration is the only default the
   * compiler can use (see `defaultDuration`'s `fallback`).
   */
  presetDuration?: number;
  /** The preset's declared origin (page-turn hinge, #110), when it
   *  sets one in its defaults. Explicit config origin wins. */
  presetOrigin?: string;
}

/**
 * Resolve a config to its effects (Rule A: `effects` wins over `preset`).
 * Throws `ANIMIN_UNKNOWN_PRESET` for an unresolvable preset,
 * `ANIMIN_UNSUPPORTED` for a preset with no effects of its own
 * (`assemble` is a composition, not one animation — `animin()` expands
 * it; the compiler cannot), and `ANIMIN_INVALID_CONFIG` when neither
 * `preset` nor `effects` is present — the compiler assumes a valid
 * config, but it never silently invents motion for an unresolvable one.
 */
function resolveEffects(
  cfg: AnimationConfig,
  resolvePreset?: ResolvePreset,
): ResolvedEffects {
  if (Array.isArray(cfg.effects) && cfg.effects.length > 0) {
    return { effects: cfg.effects, params: {} };
  }
  if (typeof cfg.preset === "string") {
    const def = resolvePreset?.(cfg.preset, cfg);
    if (def === undefined) {
      const removed = REMOVED_PRESETS[cfg.preset];
      const suggestion = closestMatch(cfg.preset, PRESET_NAMES);
      throw new AniminError({
        code: "ANIMIN_UNKNOWN_PRESET",
        field: "preset",
        received: cfg.preset,
        expected: "a known preset name",
        fix: removed
          ? `"${cfg.preset}" was removed in the 17-preset consolidation (#150) — use ${removed}.`
          : suggestion
            ? `Did you mean "${suggestion}"?`
            : "Use a preset from the §8 catalogue.",
      });
    }
    if (def.effects.length === 0) {
      throw new AniminError({
        code: "ANIMIN_UNSUPPORTED",
        field: "preset",
        received: cfg.preset,
        expected: "a preset with effects",
        fix: `"${cfg.preset}" is a composition, not a single animation — use animin() or sequence(), not compile().`,
      });
    }
    const meta = PRESET_META[cfg.preset];
    const params: Record<string, unknown> = { ...def.defaults };
    if (meta !== undefined) {
      for (const key of Object.keys(meta[2])) {
        if (key in cfg) params[key] = cfg[key];
      }
    }
    const d = def.defaults;
    const iterations = d.iterations;
    const direction = d.direction;
    return {
      effects: def.effects.map((p) => substitutePrim(p, params)),
      params,
      presetEasing:
        typeof def.defaults.easing === "string"
          ? def.defaults.easing
          : undefined,
      presetIterations:
        iterations === "infinite" ||
        (typeof iterations === "number" && iterations >= 1)
          ? iterations
          : undefined,
      presetDirection:
        typeof direction === "string" &&
        (direction === "normal" ||
          direction === "reverse" ||
          direction === "alternate" ||
          direction === "alternate-reverse")
          ? direction
          : undefined,
      presetDuration: parseTime(d.duration) ?? undefined,
      presetOrigin:
        typeof d.origin === "string" && d.origin !== "" ? d.origin : undefined,
    };
  }
  throw new AniminError({
    code: "ANIMIN_INVALID_CONFIG",
    field: "preset|effects",
    received: undefined,
    expected: 'one of "preset" or "effects"',
    fix: 'Add preset: "fade", or effects: [{ name: "opacity", from: 0, to: 1 }].',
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
        value: p.from !== undefined ? p.from : PRIMITIVES[p.name].identity,
      },
      {
        offset: 1,
        value: p.to !== undefined ? p.to : PRIMITIVES[p.name].identity,
      },
    ];
  }
  if (inverted && p.name === "mask") {
    // Rule M for mask (#146): inversion toggles reveal ↔ hide and
    // keeps the front travelling the same direction — Exit removes
    // behind the front (top first for direction "bottom"), it does
    // not retreat the reveal. A plain from ↔ to swap would shrink
    // the visible region from the far edge instead.
    stops = stops.map((s) => ({
      offset: s.offset,
      value: { ...(s.value as MaskValue), hide: !(s.value as MaskValue).hide },
    }));
  } else if (inverted) {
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
 * One primitive's value at a stop as a WAAPI keyframe entry, read from
 * the table (`src/primitives.ts`): the WAAPI property name, the
 * rendered value, and — for transform primitives — the position in
 * the locked order. The merge joins transform fragments translate →
 * rotate → scale (§4.1); every other primitive owns its property.
 */
function primProp(
  name: PrimitiveName,
  value: PrimitiveValue,
): { key: string; value: string | number; order?: number } {
  const def = PRIMITIVES[name];
  return { key: def.waapi, value: def.render(value), order: def.transformOrder };
}

/** Merge per-primitive stops into one shared keyframe set (§4.1). */
function mergeStops(prims: PrimStops[]): Keyframe[] {
  const offsets = [
    ...new Set(prims.flatMap((p) => p.stops.map((s) => s.offset))),
  ].sort((a, b) => a - b);
  const tilt = prims.find((p) => p.name === "tilt");
  // Perspective is a constant of the tilt primitive, not an animated
  // value: the first specified perspective wins for every stop
  // (default 1000px), so `from: {perspective: 800}` does not drift
  // back to 1000 at the to stop (#108).
  const perspective =
    tilt?.stops
      .map((s) => (s.value as TiltValue).perspective)
      .find((v) => v !== undefined) ?? 1000;
  const merged = offsets.map((offset) => {
    const kf: Record<string, string | number> = { offset };
    if (tilt !== undefined) {
      // Locked 3D order (#108): perspective, translate3d, rotateX,
      // rotateY, then the 2D rotate/scale fragments when present.
      const byName = new Map(prims.map((p) => [p.name, valueAt(p.stops, offset)]));
      kf.transform = renderTiltTransform(
        { ...(byName.get("tilt") as TiltValue), perspective },
        byName.get("translate") as TranslateValue | undefined,
        byName.get("rotate"),
        byName.get("scale"),
      );
      for (const p of prims) {
        const prop = primProp(p.name, valueAt(p.stops, offset));
        if (prop.order === undefined) kf[prop.key] = prop.value;
      }
      return kf as Keyframe;
    }
    const parts: Array<[number, string]> = [];
    for (const p of prims) {
      const prop = primProp(p.name, valueAt(p.stops, offset));
      if (prop.order !== undefined) parts.push([prop.order, prop.value as string]);
      else kf[prop.key] = prop.value;
    }
    if (parts.length > 0) {
      // Locked transform order: translate, then rotate, then scale (§4.1).
      // 2D-only output is byte-identical to pre-tilt (#108).
      parts.sort((a, b) => a[0] - b[0]);
      kf.transform = parts.map(([, s]) => s).join(" ");
    }
    return kf as Keyframe;
  });
  // Mask companions (#146): size/repeat/position ride with the
  // gradient — position carries the motion (gradients themselves
  // do not interpolate), and `-webkit-mask-image` covers Safari.
  const mask = prims.find((p) => p.name === "mask");
  if (mask !== undefined) {
    merged.forEach((kf, i) => {
      Object.assign(
        kf,
        maskProps(valueAt(mask.stops, offsets[i]) as MaskValue),
      );
    });
  }
  return merged;
}

/**
 * Render a property value for the CSS text. At the `from` stop (offset 0)
 * the value variables (§4.2) are referenced with the literal as fallback,
 * so retuning in plain CSS works without re-compiling; every other stop
 * carries the literal. The var references come from the primitive table
 * (`src/primitives.ts`) — the CSS property name is the lookup key, never
 * the WAAPI camelCase name (step 3's `clipPath` var-ref bug).
 */
function cssValue(
  prop: string,
  literal: string,
  offset: number,
  primNames: ReadonlySet<PrimitiveName>,
): string {
  if (prop === "transform" && offset === 1 && literal.includes("perspective(")) {
    // Tilt to-stop reads the --an-to-* variables (#108); every other
    // primitive keeps the from-stop-only rule.
    return PRIMITIVES.tilt.varRefTo?.(literal) ?? literal;
  }
  if (offset !== 0) return literal;
  if (prop === "transform") {
    let out = literal;
    // Only primitives the animation uses get var references (#108:
    // a tilt-only transform must not reference --an-x/--an-y).
    const names = ["tilt", "translate", "rotate", "scale"] as const;
    TRANSFORM_DEFS.forEach((def, i) => {
      if (primNames.has(names[i])) out = def.varRef(out);
    });
    return out;
  }
  const def = primitiveByCss(prop);
  return def === undefined ? literal : def.varRef(literal);
}

/** An offset as a percentage, trimmed (`0%`, `50%`, `33.333%`). */
const pct = (offset: number): string => {
  const p = Math.round(offset * 100000) / 1000;
  return String(p === 0 ? 0 : p);
};

/** Render the shared keyframe set as one `@keyframes` rule (§4.3). */
function renderCssText(name: string, keyframes: Keyframe[], primNames: ReadonlySet<PrimitiveName>): string {
  const stops = keyframes.map((kf) => {
    const body = Object.entries(kf)
      .filter(([k]) => k !== "offset")
      .map(([k, v]) => {
        if (k === "easing") {
          // Per-keyframe timing function (§4.3, #94): the segment
          // starting at this keyframe carries the easing, and the
          // --an-easing variable stays the retune knob — the literal
          // is the fallback, so retuning in plain CSS still works
          // without re-compiling.
          return `animation-timing-function:var(--an-easing,${String(v)})`;
        }
        // The CSS property name comes from the primitive table, not
        // the WAAPI camelCase key (step 3's `clipPath` bug).
        const prop = cssProperty(k);
        return `${prop}:${cssValue(prop, String(v), kf.offset as number, primNames)}`;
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
    const def = PRIMITIVES[p.name];
    const vals = def.allVarValues
      ? def.allVarValues(valueAt(p.stops, 0), valueAt(p.stops, 1))
      : def.varValues(valueAt(p.stops, 0));
    def.vars.forEach((name, i) => {
      vars[name] = String(vals[i]);
    });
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
 * input and resolves timing with the same functions the timing module
 * uses (`defaultDuration`, `parseTime`), so the two can never disagree.
 * Presets resolve through `resolvePreset` (step 9's registry contract);
 * without a resolver, any preset throws `ANIMIN_UNKNOWN_PRESET`.
 */
export function compile(
  config: AnimationConfig,
  resolvePreset?: ResolvePreset,
  /**
   * Force the reduced-motion degradation regardless of the OS
   * preference (step 10): the scanner compiles each declarative
   * animation a second time with the preference forced on, so the
   * generated stylesheet can ship the degraded form under
   * `@media (prefers-reduced-motion: reduce)` — a static `@keyframes`
   * file cannot react to a mid-session toggle on its own. The WAAPI
   * path never needs this: it re-reads the preference per run (§9.4).
   */
  forceReducedMotion = false,
): CompiledAnimation {
  const { effects, params, presetEasing, presetIterations, presetDirection, presetDuration, presetOrigin } =
    resolveEffects(config, resolvePreset);
  // Rule N explicit origin wins over a preset-declared origin
  // (page-turn's hinge, #110).
  const originRaw = config.origin ?? presetOrigin;
  const origin = originRaw === undefined ? undefined : originCss(originRaw);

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

  let prims = effects.map((p) => primStops(p, inverted));

  // Reduced motion (§12): the timing half of the degradation comes
  // from the timing module — `degraded()` caps/forces the duration,
  // iterations, direction and fill exactly as §12 prescribes, so the
  // compiler and the demo's degraded totals can never disagree. The
  // keyframe half (instant: [identity, end] stops; auto/opacity:
  // opacity primitives only) stays here: it needs the stops, which
  // the timing module never sees. A runtime preset's declared
  // duration is pre-filled so `degraded()` resolves the same bare
  // duration the timing below would (`defaultDuration`'s fallback).
  const rm = config.reducedMotion ?? "auto";
  const degrading =
    rm !== "off" && (forceReducedMotion || prefersReducedMotion());
  const eff: AnimationConfig = degrading
    ? (degraded(
        presetDuration !== undefined && config.duration === undefined
          ? { ...config, duration: presetDuration }
          : config,
        rm,
      ) as AnimationConfig)
    : config;

  const timing: CompiledTiming = {
    duration: parseTime(eff.duration) ?? defaultDuration(eff, presetDuration),
    delay: parseTime(eff.delay) ?? 0,
    easing: resolveEasing(
      config.easing ?? presetEasing ?? DEFAULT_EASING,
    ),
    // Preset timing defaults (loop/emphasis): the config always wins.
    // `direction` is the timing field only when its value is a timing
    // direction — a preset edge (`left` on fade) belongs to the
    // preset parameter, which the registry already resolved, so it must
    // never leak into the playback direction.
    iterations: eff.iterations ?? presetIterations ?? 1,
    direction:
      typeof eff.direction === "string" &&
      (eff.direction === "normal" ||
        eff.direction === "reverse" ||
        eff.direction === "alternate" ||
        eff.direction === "alternate-reverse")
        ? eff.direction
        : (presetDirection ?? "normal"),
    fill: eff.fill ?? "both",
  };

  if (degrading) {
    if (rm === "instant") {
      // Jump to the end state: [identity @ 0, end @ 1], duration 0.
      // The identity stop keeps a trigger-gated animation in its
      // natural state before it fires (fill backwards shows the first
      // keyframe while paused); play() finishes the 0 ms run at once.
      // Direction is forced `normal` and a `none` fill becomes
      // `forwards`, or a reversed / unfilled run would land anywhere
      // but the end state.
      prims = prims.map((p) => ({
        name: p.name,
        stops: [
          { offset: 0, value: PRIMITIVES[p.name].identity },
          { offset: 1, value: valueAt(p.stops, 1) },
        ],
      }));
    } else {
      // `auto` / `opacity`: only opacity survives, ≤ 200 ms, once.
      // A loop renders its end state statically (one capped pass,
      // held by the default `both` fill); an animation with no
      // opacity primitive degrades to no keyframes at all — its end
      // state is its natural state.
      const maskPrim = prims.find((p) => p.name === "mask");
      prims = prims.filter((p) => p.name === "opacity");
      if (prims.length === 0 && maskPrim !== undefined) {
        // Gradient-fade (#146) has no opacity primitive, but its
        // reduced form is a plain opacity fade (≤ 200 ms via
        // `degraded()`), not a static end state: enter fades in,
        // exit (mask hide) fades out.
        const hide = (valueAt(maskPrim.stops, 1) as MaskValue).hide === true;
        prims = [
          {
            name: "opacity",
            stops: [
              { offset: 0, value: hide ? 1 : 0 },
              { offset: 1, value: hide ? 0 : 1 },
            ],
          },
        ];
      }
    }
  }

  const keyframes = mergeStops(prims);

  // Easing lives on the keyframes (§4.3, #94): the resolved easing is
  // attached to every keyframe but the last, so each segment carries
  // it and explicit offsets map to wall time. The animation-level
  // easing (playback options, scan class/media rules) is linear — an
  // animation-level non-linear easing warps the offset-defined beats:
  // the #94 zoom defect, where the fade beat ended at ~14% of wall
  // time instead of 50%. Single-segment animations are unaffected in
  // behaviour (one segment carrying the easing ≡ the same easing at
  // the animation level); multi-beat presets (zoom, blur) get their
  // specified beat boundaries in wall time.
  for (let i = 0; i < keyframes.length - 1; i++) {
    keyframes[i].easing = timing.easing;
  }

  const variables = buildVariables(prims, timing, params);

  // Deterministic naming + dedup (§4.3): same canonical keyframe set →
  // same name → the cached object. `origin` is part of the canonical
  // input: it is not in the keyframes, so without it two configs
  // differing only in origin would share a name and a cached object.
  // `canonicalJson` drops `undefined`, so configs without an origin
  // hash exactly as before — no existing name changes.
  const canonical = canonicalJson({ keyframes, timing, origin });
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
    cssText: renderCssText(name, keyframes, new Set(prims.map((p) => p.name))),
    origin,
  };
  cache.set(name, { compiled, canonical });
  return compiled;
}
