// Animin — attribute + CSS surfaces (spec §10).
//
// `scan()` is the declarative spelling of the config: `data-animin-*`
// attributes parse into the same `AnimationConfig` the JS API takes
// (§10.2), and `.an-<preset>` classes apply a preset with defaults
// from the generated stylesheet (§10.3). Both read the one compiler —
// there is no second implementation, so the equivalence rule (§10.2)
// holds by construction: an attribute set and the JS config with the
// same fields compile to the identical keyframe set and name.
//
// Routing (one decision, stated plainly): the CSS path is for
// animations that need no live object — `load`, `in-view`, `click`.
// Anything needing a live `Animation` goes through `animin()` (WAAPI):
// `hover` / `focus` (reversal is JS-API-only, §5.3), `event` (per-run
// overrides), `manual` (there is no handle to play it from),
// `draw-in` (the runtime length, §10.3) and `assemble` (a composition,
// not one animation — `compile()` refuses it, as it does for
// `animin()`). A static `@keyframes` file cannot react to a mid-session
// reduced-motion toggle, so every injected rule also ships its degraded
// form under `@media (prefers-reduced-motion: reduce)` (step 8's
// compiler does the degrading; the scanner compiles the same config a
// second time with the preference forced on).
//
// Attributes cannot throw (§10.2): an unparsable value or a config
// that fails validation is a `console.warn` naming the element and
// attribute, and the element is left unwired (a later re-scan can wire
// it once the markup is fixed). Wired elements are marked with
// `data-animin-wired`, so re-scanning is safe. A `data-animin` value
// carrying operators/options is a sequence string (§10.4): it parses
// whole-or-nothing into a `SequenceConfig` and plays through the same
// Timeline the JS API builds.

import { AniminError, editDistance } from "./errors";
import { BUILTIN_EASING_NAMES, isRegisteredEasing } from "./easings";
import {
  canonicalJson,
  compile,
  type CompiledAnimation,
} from "./compile";
import { PRESET_META, PRESET_NAMES, REMOVED_PRESETS } from "./preset-meta";
import { animin, sequence } from "./playback";
import { resolvePreset } from "./registry";
import { wireTrigger } from "./triggers";
import type {
  AnimationConfig,
  KeyframeEntry,
  PrimitiveConfig,
  SequenceConfig,
  StaggerConfig,
  Step,
  TriggerConfig,
} from "./types";
import { parseTime, staggerOffset } from "./timing";
import {
  applyTargetEffect,
  hasPerspectiveTransform,
  resolveOrigins,
} from "./target";
import { validate } from "./validate";
import { NINE, nineCode } from "./nine";

/** Marker for an element `scan()` already wired (§10.2). */
const WIRED = "data-animin-wired";

/** Trigger-config params, folded into the `trigger` object (§6, §10.2). */
const TRIGGER_PARAMS = new Set([
  "once",
  "threshold",
  "rootMargin",
  "reverse",
  "name",
  "target",
]);

const kebab = (s: string): string =>
  s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** `"true"` / `"false"` → booleans, a bare number → ms; else the string. */
function parseValue(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

/** `<div data-animin="fade">` — what a warning names (§10.2). */
function describe(el: Element): string {
  const preset = el.getAttribute("data-animin");
  const cls = el.getAttribute("class");
  return `<${el.tagName.toLowerCase()}${preset !== null ? ` data-animin="${preset}"` : ""}${preset === null && cls !== null ? ` class="${cls}"` : ""}>`;
}

/** A validation field path → the attribute that carries it. */
function attrName(field: string): string {
  if (field === "preset") return "data-animin";
  const leaf = field.split(/[.\[]/).pop() ?? field;
  return `data-animin-${leaf.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** What `parseAttributes` returns: the config, its stagger, and any
 *  validation errors (empty when valid). Exported for tests; the public
 *  surface stays minimal (§9) — `scan()` is the public entry point. */
export interface AttributeParse {
  config: AnimationConfig;
  stagger?: StaggerConfig;
  errors: AniminError[];
}

/**
 * Parse one element's `data-animin-*` attributes into a config (§10.2).
 * The mapping is one-to-one with §3.1 field names, lowercased after the
 * `data-animin-` prefix; `root-margin` → `rootMargin`,
 * `reduced-motion` → `reducedMotion`. Trigger params (`once`,
 * `threshold`, `root-margin`, `reverse`, `name`, `target`) fold into
 * the `trigger` object; `stagger` / `stagger-from` stay out of the
 * config (stagger is a §5.2 grouping, not a config field — `scan()`
 * applies it). `data-animin="custom"` reads `data-animin-effects`
 * (JSON `PrimitiveConfig[]`). Pure: it never warns and never throws —
 * errors ride in the result for `scan()` to report.
 */
export function parseAttributes(el: Element): AttributeParse {
  const config: AnimationConfig = {};
  const errors: AniminError[] = [];
  let stagger: StaggerConfig | undefined;
  const preset = el.getAttribute("data-animin");
  if (preset !== null) config.preset = preset;
  const trigger: Record<string, unknown> = {};
  let triggerSeen = false;
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name;
    if (name === "data-animin" || name === WIRED) continue;
    if (!name.startsWith("data-animin-")) continue;
    const suffix = name.slice("data-animin-".length);
    const value = attr.value;
    if (suffix === "effects") {
      try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed)) throw new Error("not an array");
        (config as Record<string, unknown>).effects = parsed;
      } catch {
        errors.push(
          new AniminError({
            code: "ANIMIN_INVALID_CONFIG",
            field: "effects",
            received: value,
            expected: "JSON-encoded PrimitiveConfig[]",
            fix: "Fix the JSON in data-animin-effects.",
          }),
        );
      }
      continue;
    }
    if (suffix === "stagger") {
      stagger = {
        ...(stagger ?? {}),
        gap: parseValue(value) as number | string,
      };
      continue;
    }
    if (suffix === "stagger-from") {
      stagger = {
        ...(stagger ?? {}),
        from: value as StaggerConfig["from"],
      };
      continue;
    }
    if (suffix === "trigger") {
      trigger.type = value;
      triggerSeen = true;
      continue;
    }
    const camel = kebab(suffix);
    if (TRIGGER_PARAMS.has(camel)) {
      trigger[camel] = parseValue(value);
      triggerSeen = true;
      continue;
    }
    (config as Record<string, unknown>)[camel] = parseValue(value);
  }
  if (triggerSeen) config.trigger = trigger as unknown as TriggerConfig;
  const check = validate(config);
  return { config, stagger, errors: [...errors, ...check.errors] };
}

// --- Sequence string (§10.4) ----------------------------------------------

/** Easing short codes (§10.4); full built-in/registered names also work. */
const EASING_CODES: Record<string, string> = {
  l: "linear",
  e: "ease",
  ei: "ease-in",
  eo: "ease-out",
  eio: "ease-in-out",
  s: "smooth",
  o: "overshoot",
};

/** `dir:` values → travel direction (§8.6, §10.4, #155): nine-point
 *  codes (uppercase accepted), edge words, and u/d/l/r shorthand. */
const DIR_VALUES: Record<string, string> = {
  u: "top", up: "top", d: "bottom", down: "bottom",
  l: "left", left: "left", r: "right", right: "right",
};

/**
 * A suggestion only for an exact-prefix or edit-distance-1 near miss
 * with exactly one candidate (§10.4) — never a guess beyond that.
 */
function suggestion(word: string, candidates: readonly string[]): string | null {
  const hits = candidates.filter(
    (c) =>
      c.startsWith(word) || word.startsWith(c) || editDistance(word, c) === 1,
  );
  return hits.length === 1 ? hits[0] : null;
}

/** What `parseSequenceString` returns. Exported for tests (§10.4). */
export interface SequenceStringParse {
  config?: SequenceConfig;
  error?: string;
}

/**
 * Parse a `data-animin` sequence string (§10.4) into the same
 * `SequenceConfig` the JS API builds — one compiler, one Timeline.
 * Hand-written recursive descent over the grammar
 * `sequence := group ("|" group)*`, `group := term ("+" term)*`,
 * `term := animation | "(" sequence ")"`. Pure: never warns, never
 * throws; a parse error rides in the result for `scan()` to report,
 * and the whole string fails — never half a sequence.
 */
export function parseSequenceString(value: string): SequenceStringParse {
  let pos = 0;
  const fail = (msg: string): never => {
    throw new Error(msg);
  };
  const skipWs = (): void => {
    while (pos < value.length && /\s/.test(value[pos])) pos++;
  };
  const peek = (): string => {
    skipWs();
    return value[pos] ?? "";
  };
  /** One whitespace/operator-delimited token, or "" at an operator/end. */
  const token = (): string => {
    skipWs();
    const start = pos;
    while (pos < value.length && !/[\s+|()]/.test(value[pos])) pos++;
    return value.slice(start, pos);
  };

  function parseAnimation(): AnimationConfig {
    const name = token();
    if (name === "") {
      fail(`empty group near "${peek() || "end of string"}" — add a preset name`);
    }
    if (!PRESET_NAMES.includes(name)) {
      const removed = REMOVED_PRESETS[name];
      const hint = suggestion(name, PRESET_NAMES);
      fail(
        removed
          ? `unknown preset "${name}" — removed in the 17-preset consolidation (#150); use ${removed}`
          : `unknown preset "${name}"${hint ? ` — did you mean "${hint}"?` : ""}`,
      );
    }
    const cfg: AnimationConfig = { preset: name };
    const seen = new Set<string>();
    for (;;) {
      const c = peek();
      if (c === "" || c === "+" || c === "|" || c === ")") break;
      const tok = token();
      if (tok === "") fail(`unexpected "${c}" after "${name}"`);
      const colon = tok.indexOf(":");
      if (colon === -1) {
        if (tok !== "ent" && tok !== "out") {
          fail(`unknown flag "${tok}" — use "ent" or "out"`);
        }
        if (seen.has("mode")) fail(`duplicate flag "${tok}" on "${name}"`);
        seen.add("mode");
        cfg.mode = tok === "ent" ? "in" : "out";
        continue;
      }
      const key = tok.slice(0, colon);
      const raw = tok.slice(colon + 1);
      if (!["dur", "del", "eas", "dir", "org", "dist", "ang", "per", "dep", "soft"].includes(key)) {
        const hint = suggestion(key, ["dur", "del", "eas", "dir", "org", "dist", "ang", "per", "dep", "soft"]);
        fail(
          `unknown option "${tok}"${hint ? ` — did you mean "${hint}:"?` : ""}`,
        );
      }
      if (seen.has(key)) fail(`duplicate option "${tok}" on "${name}"`);
      seen.add(key);
      if (key === "dur" || key === "del") {
        const m = /^(\d+(?:\.\d+)?)(ms|s)?$/.exec(raw);
        if (!m) fail(`bad time "${tok}" — use e.g. "dur:2s" or "dur:500ms"`);
        const ms =
          (m as RegExpExecArray)[2] === "s"
            ? Number((m as RegExpExecArray)[1]) * 1000
            : Number((m as RegExpExecArray)[1]);
        if (ms > 60000) fail(`time "${tok}" is over the 60000ms maximum`);
        if (key === "dur") cfg.duration = ms;
        else cfg.delay = ms;
      } else if (key === "eas") {
        const easing =
          EASING_CODES[raw] ??
          ((BUILTIN_EASING_NAMES as readonly string[]).includes(raw) ||
          isRegisteredEasing(raw)
            ? raw
            : undefined);
        if (easing === undefined) {
          const hint = suggestion(raw, [
            ...Object.keys(EASING_CODES),
            ...BUILTIN_EASING_NAMES,
          ]);
          fail(
            `unknown easing "${tok}"${hint ? ` — did you mean "eas:${hint}"?` : ""}`,
          );
        }
        cfg.easing = easing;
      } else if (key === "org") {
        const code = raw.toLowerCase();
        if (!(code in NINE)) {
          fail(`unknown origin "${tok}" — use org:tl/tc/tr/ml/mc/mr/bl/bc/br`);
        }
        cfg.origin = code;
      } else if (key === "dir") {
        const edge = DIR_VALUES[raw.toLowerCase()] ?? nineCode(raw);
        if (edge === undefined || edge === "mc") {
          fail(`unknown direction "${tok}" — use dir:tl/tc/tr/ml/mr/bl/bc/br (mc = no travel) or dir:u/d/l/r`);
        }
        const kind = PRESET_META[name][2].direction;
        if (kind === undefined || (kind === "e2" && edge !== "left" && edge !== "right" && edge !== "ml" && edge !== "mr")) {
          fail(`"${tok}" does not apply to preset "${name}"`);
        }
        cfg.direction = (kind === "e2" ? (edge === "ml" ? "left" : edge === "mr" ? "right" : edge) : edge) as AnimationConfig["direction"];
      } else if (key === "soft") {
        // Gradient-fade softness (#146): a bare 0–1 number; the
        // range check rides validate() at the end, so an
        // out-of-range value fails the whole string.
        const m = /^(-?\d+(?:\.\d+)?)$/.exec(raw);
        if (!m) fail(`bad softness "${tok}" — use e.g. "soft:0.35"`);
        if (PRESET_META[name][2].softness === undefined) {
          fail(`"${tok}" does not apply to preset "${name}"`);
        }
        cfg.softness = Number((m as RegExpExecArray)[1]);
      } else if (key === "dist") {
        const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(raw);
        if (!m) fail(`bad distance "${tok}" — use e.g. "dist:24" or "dist:48px"`);
        if (PRESET_META[name][2].distance === undefined) {
          fail(`"${tok}" does not apply to preset "${name}"`);
        }
        cfg.distance = Number((m as RegExpExecArray)[1]);
      } else {
        // 3D options (#110): ang: degrees, per:/dep: px. Bare number
        // or the matching suffix; range checks ride validate() at
        // the end, so an out-of-range value fails the whole string.
        const param = { ang: "angle", per: "perspective", dep: "depth" }[key] as string;
        const suffix = key === "ang" ? "deg" : "px";
        const m = new RegExp(`^(-?\\d+(?:\\.\\d+)?)(${suffix})?$`).exec(raw);
        if (!m) {
          fail(`bad ${param} "${tok}" — use e.g. "${key}:${key === "ang" ? "90" : key === "per" ? "1000" : "-140"}"`);
        }
        if (PRESET_META[name][2][param] === undefined) {
          fail(`"${tok}" does not apply to preset "${name}"`);
        }
        cfg[param] = Number((m as RegExpExecArray)[1]);
      }
    }
    return cfg;
  }

  function parseTerm(): AnimationConfig | SequenceConfig {
    if (peek() === "(") {
      pos++;
      const inner = parseSequence();
      if (peek() !== ")") fail(`unbalanced "(" — add the closing ")"`);
      pos++;
      // A parenthesised single group is that group, not a serial
      // wrapper around it — the compiled Timeline is the same either
      // way, and the config stays the simplest equivalent spelling.
      return inner.steps.length === 1 ? inner.steps[0].config : inner;
    }
    return parseAnimation();
  }

  function parseGroup(): Step {
    const terms: Array<AnimationConfig | SequenceConfig> = [parseTerm()];
    while (peek() === "+") {
      pos++;
      terms.push(parseTerm());
    }
    return terms.length === 1
      ? { config: terms[0] }
      : {
          config: {
            steps: terms.map((config) => ({ config })),
            mode: "parallel",
          },
        };
  }

  function parseSequence(): SequenceConfig {
    const steps: Step[] = [parseGroup()];
    while (peek() === "|") {
      pos++;
      steps.push(parseGroup());
    }
    return { steps, mode: "serial" };
  }

  try {
    if (peek() === "") fail(`empty sequence string — add a preset name`);
    const config = parseSequence();
    const rest = peek();
    if (rest !== "") fail(`unexpected "${rest}" — check the parentheses`);
    const check = validate(config);
    if (!check.valid) return { error: check.errors[0].message };
    return { config };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * True when a `data-animin` value is a sequence string (§10.4), not a
 * plain preset name: it carries an operator, a parenthesis, a
 * `key:value` option, or whitespace-separated tokens (flags).
 */
function isSequenceString(value: string): boolean {
  return /[+|():]/.test(value) || /\s/.test(value.trim());
}

/**
 * Wire one sequence-string element (§10.4): parse whole-or-nothing,
 * keep the trigger params, ignore animation fields (warn once), and
 * play the compiled Timeline through `sequence()` — the same
 * machinery the JS API builds. Failures warn and leave it unwired.
 */
function wireSequence(el: Element, value: string): void {
  const parsed = parseSequenceString(value);
  if (parsed.error !== undefined || parsed.config === undefined) {
    console.warn(`Animin: skipping ${describe(el)} — ${parsed.error}`);
    return;
  }
  const trigger: Record<string, unknown> = {};
  let triggerSeen = false;
  const ignored: string[] = [];
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name;
    if (name === "data-animin" || name === WIRED) continue;
    if (!name.startsWith("data-animin-")) continue;
    const suffix = name.slice("data-animin-".length);
    if (suffix === "trigger") {
      trigger.type = attr.value;
      triggerSeen = true;
      continue;
    }
    const camel = kebab(suffix);
    if (TRIGGER_PARAMS.has(camel)) {
      trigger[camel] = parseValue(attr.value);
      triggerSeen = true;
      continue;
    }
    ignored.push(name);
  }
  const config = parsed.config;
  if (triggerSeen) {
    const check = validate({ ...config, trigger });
    if (!check.valid) {
      for (const e of check.errors) {
        console.warn(
          `Animin: skipping ${describe(el)} — ${attrName(e.field)}: ${e.message}`,
        );
      }
      return;
    }
  }
  if (ignored.length > 0) {
    console.warn(
      `Animin: ${describe(el)} — ignoring ${ignored.join(", ")}: the string is the whole declaration`,
    );
  }
  try {
    sequence(config.steps, {
      mode: config.mode,
      target: el,
      trigger: triggerSeen
        ? (trigger as unknown as TriggerConfig)
        : { type: "load" },
    });
    el.setAttribute(WIRED, "");
  } catch (err) {
    console.warn(
      `Animin: skipping ${describe(el)} — ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

// --- Generated stylesheet (§4.3) -----------------------------------------

interface DocState {
  style: HTMLStyleElement;
  injected: Set<string>;
}

/** One generated `<style>` per document, appended to `<head>` (§4.3). */
const docStates = new WeakMap<Document, DocState>();

function docState(doc: Document): DocState {
  let st = docStates.get(doc);
  if (st === undefined || !st.style.isConnected) {
    // A removed style element (a test resetting the DOM, an author
    // replacing <head>) must not swallow future injections — recreate
    // the state and start the dedup set over.
    const style = doc.createElement("style");
    style.setAttribute("data-animin", "");
    (doc.head ?? doc.documentElement).appendChild(style);
    st = { style, injected: new Set() };
    docStates.set(doc, st);
  }
  return st;
}

const iter = (t: CompiledAnimation["timing"]): string =>
  t.iterations === "infinite" ? "infinite" : String(t.iterations);

/**
 * The class rule for one compiled animation. Timing reads the `--an-*`
 * variables (falling back to the compiled literals), so retuning in
 * plain CSS works without re-compiling (§4.2); direction and fill are
 * literals — the compiler writes no variables for them. The
 * animation-level timing function is linear: the easing lives on the
 * keyframes (§4.3, #94) — each keyframe block carries
 * `animation-timing-function:var(--an-easing,…)` — so a non-linear
 * function here would warp the offset-defined beats.
 *
 * Origin rides the rule too (#118): a compiled origin (page-turn's
 * hinge, or an explicit Rule N origin) is emitted as
 * `transform-origin`, and a tilt without one gets the centre origin
 * playback would set — the class spelling must hinge where the
 * JS/attribute spellings do, with no inline style to lean on. An
 * author's inline `transform-origin` still wins over the rule.
 * Transform animations additionally get an SVG-scoped rule carrying
 * the §11 `transform-box:fill-box` + origin (centre unless compiled
 * otherwise), so `.an-zoom` on a `<path>` scales around the shape
 * like `animin()` does; HTML targets keep their sane defaults.
 */
function classRule(selector: string, c: CompiledAnimation): string {
  const t = c.timing;
  const hasTransform = c.keyframes.some((kf) => "transform" in kf);
  // Origin rides the rule too (#118, #143): the decided origins come
  // from the target-effect module, so the class spelling hinges where
  // the JS/attribute spellings do, with no inline style to lean on.
  const { origin, svgOrigin } = resolveOrigins(c);
  const main =
    `${selector}{animation-name:${c.name};` +
    `animation-duration:var(--an-duration,${t.duration}ms);` +
    `animation-delay:var(--an-delay,${t.delay}ms);` +
    `animation-timing-function:linear;` +
    `animation-iteration-count:var(--an-iterations,${iter(t)});` +
    `animation-direction:${t.direction};animation-fill-mode:${t.fill}` +
    (origin !== undefined ? `;transform-origin:${origin}` : "") +
    `}`;
  if (!hasTransform) return main;
  return (
    main +
    `svg ${selector},svg${selector}{transform-box:fill-box;` +
    `transform-origin:${svgOrigin}}`
  );
}

/**
 * The reduced-motion variant of a class rule (§12). Timing is literal
 * (the inline variables carry the *normal* values), and the reduced
 * compile's variables are forced with `!important` — the reduced
 * keyframes' from-stops reference the value variables, and without
 * the override they would resolve to the normal from-values the
 * scanner wrote inline. `!important` in a stylesheet beats inline
 * (non-important) values, so the degraded from-state is the identity.
 */
function mediaRule(selector: string, rm: CompiledAnimation): string {
  const t = rm.timing;
  const vars = Object.entries(rm.variables)
    .map(([k, v]) => `${k}:${v}!important`)
    .join(";");
  return (
    `${selector}{animation-name:${rm.name};` +
    `animation-duration:${t.duration}ms;animation-delay:${t.delay}ms;` +
    // Linear here, as in classRule: the easing lives on the keyframes
    // (§4.3, #94), and the --an-easing variable the keyframe blocks
    // reference is forced above with the rest of the variables.
    `animation-timing-function:linear;` +
    `animation-iteration-count:${iter(t)};` +
    `animation-direction:${t.direction};animation-fill-mode:${t.fill};${vars}}`
  );
}

/**
 * Inject one compiled animation's rules: the `@keyframes` rule, the
 * class rule, and — unless the config opts out (`reducedMotion: "off"`)
 * — the degraded form under the media query. Deduped by compiled name
 * + selector + reduced-motion mode, so re-scanning and shared
 * animations never duplicate rules. When the preference is already on
 * at scan time, the compile *is* the degraded form and the forced
 * recompile returns the same object — the variant is skipped.
 */
function inject(
  doc: Document,
  config: AnimationConfig,
  compiled: CompiledAnimation,
  selector: string,
): void {
  const st = docState(doc);
  const rmMode = config.reducedMotion ?? "auto";
  const key = `${compiled.name}|${selector}|${rmMode}`;
  if (st.injected.has(key)) return;
  st.injected.add(key);
  let css = compiled.cssText + classRule(selector, compiled);
  if (rmMode !== "off") {
    const rm = compile(config, resolvePreset, true);
    if (rm.name !== compiled.name) {
      css += `@media (prefers-reduced-motion: reduce){${rm.cssText}${mediaRule(selector, rm)}}`;
    }
  }
  st.style.textContent += css;
}

// --- Wiring ---------------------------------------------------------------

/** A `stroke-dashoffset` that needs a runtime length (§11, §4.3). */
function hasLengthDash(effects: PrimitiveConfig[] | undefined): boolean {
  if (!Array.isArray(effects)) return false;
  return effects.some((p) => {
    if (p.name !== "stroke-dashoffset") return false;
    if (p.from === "length") return true;
    return (
      Array.isArray(p.keyframes) &&
      p.keyframes.some(
        (e) =>
          e === "length" ||
          (typeof e === "object" &&
            e !== null &&
            (e as KeyframeEntry).value === "length"),
      )
    );
  });
}

/**
 * True when the config needs a live `Animation` and cannot take the CSS
 * path: compositions (`assemble`), `draw-in` (the runtime length), and
 * triggers that need reversal (`hover` / `focus`), per-run overrides
 * (`event`), or a handle (`manual`). A custom preset resolving to a
 * length dashoffset is caught after compiling, in `wire()`.
 */
function needsWaapi(config: AnimationConfig, el?: Element): boolean {
  // SVG tilt degrades in playback (#108), so it cannot take the CSS path.
  if (
    el?.namespaceURI === "http://www.w3.org/2000/svg" &&
    Array.isArray(config.effects) &&
    config.effects.some((p) => p.name === "tilt")
  ) {
    return true;
  }
  const hasEffects =
    Array.isArray(config.effects) && config.effects.length > 0;
  if (config.preset === "assemble" && !hasEffects) return true;
  if (config.preset === "draw-in" && !hasEffects) return true;
  if (hasLengthDash(config.effects)) return true;
  const t = config.trigger?.type ?? "load";
  return t === "hover" || t === "focus" || t === "event" || t === "manual";
}

/**
 * Wire one element on the CSS path: inject the rules, write the
 * `--an-*` variables and the SVG origin (§11, same rule as playback's
 * `makeAnim`), then apply the generated class — at once for `load`,
 * on the trigger for `in-view` / `click`. `delayOverride` is the
 * staggered delay (§5.2): it rides the inline `--an-delay` variable,
 * so staggered siblings share one keyframe rule.
 */
function wireCss(
  el: Element,
  config: AnimationConfig,
  compiled: CompiledAnimation,
  delayOverride?: number,
): void {
  const doc = el.ownerDocument ?? document;
  inject(doc, config, compiled, `.${compiled.name}`);
  const style = (el as HTMLElement).style;
  for (const [k, v] of Object.entries(compiled.variables)) {
    style.setProperty(k, v);
  }
  if (delayOverride !== undefined) {
    style.setProperty("--an-delay", `${delayOverride}ms`);
  }
  // Target effect (§11, #143): the SVG origin, tilt centre origin,
  // and dash handling live in `src/target.ts`. Applied at add time
  // — not at wire time — so a trigger-gated element keeps its own
  // origin until the animation actually fires; restored on remove.
  // The returned keyframes are ignored here: the CSS path plays the
  // generated stylesheet, and a length dashoffset routes to WAAPI
  // in `wire()` before this is ever reached.
  let restoreTarget: () => void = () => {};
  const cls = compiled.name;
  const add = (): void => {
    restoreTarget = applyTargetEffect(el, compiled).restore;
    el.classList.add(cls);
  };
  const restart = (): void => {
    el.classList.remove(cls);
    // Force a reflow so re-adding restarts the animation in real
    // browsers — a same-task remove + add would otherwise coalesce.
    void (el as HTMLElement).offsetWidth;
    add();
  };
  const remove = (): void => {
    el.classList.remove(cls);
    restoreTarget();
  };
  const t = config.trigger ?? { type: "load" };
  if (t.type === "load") {
    add();
    return;
  }
  // Only in-view / click reach here. `reverse` is a no-op: reversal is
  // JS-API-only (§5.3) — hover / focus go through `animin()` instead.
  wireTrigger(el, t, {
    fire: restart,
    reverse: () => {},
    reset: remove,
    cancel: remove,
  });
}

interface Item {
  el: Element;
  config: AnimationConfig;
  stagger?: StaggerConfig;
}

/**
 * Wire one parsed element, catching failures as warnings (§10.2:
 * attributes cannot throw — the page must keep rendering). The
 * staggered delay rides the config for the WAAPI path and the inline
 * `--an-delay` variable for the CSS path (see `wireCss`).
 */
function wire(item: Item, staggerMs: number): void {
  const { el, config } = item;
  try {
    const baseDelay = parseTime(config.delay) ?? 0;
    const delay = baseDelay + staggerMs;
    const cfg =
      staggerMs === 0 ? config : { ...config, delay };
    if (needsWaapi(config, el)) {
      animin(el, cfg);
    } else {
      const compiled = compile(config, resolvePreset);
      // A custom preset resolving to a length dashoffset is WAAPI-only
      // too — the config alone cannot tell; the keyframes can.
      const dashLength = compiled.keyframes.some((kf) =>
        Object.values(kf).some((v) => v === "length"),
      );
      const svgTilt =
        el.namespaceURI === "http://www.w3.org/2000/svg" &&
        hasPerspectiveTransform(compiled.keyframes);
      if (dashLength || svgTilt) animin(el, cfg);
      else
        wireCss(
          el,
          config,
          compiled,
          staggerMs === 0 ? undefined : delay,
        );
    }
    el.setAttribute(WIRED, "");
  } catch (err) {
    console.warn(
      `Animin: skipping ${describe(el)} — ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Wire every declarative animation under `root` (spec §10.2): elements
 * carrying `data-animin-*` attributes, and elements carrying an
 * `.an-<preset>` class. `root` defaults to `document`; an Element root
 * is included when it matches. Re-scanning is safe: wired elements are
 * skipped (marked `data-animin-wired`), and stylesheet rules dedup by
 * name. The ESM build does not auto-scan — the author calls `scan()`
 * once (the CDN global build, when it lands, calls it on
 * `DOMContentLoaded`, §10.2).
 */
export function scan(root?: Element | Document): void {
  const node = root as unknown as Node | undefined;
  const doc: Document | undefined =
    node?.nodeType === 9
      ? (node as unknown as Document)
      : node?.ownerDocument ??
        (typeof document !== "undefined" ? document : undefined);
  if (doc === undefined) return;
  const scope: Element | Document =
    node?.nodeType === 1 ? (node as Element) : doc;

  // Preset classes (§10.3): one query for all 17 names; each distinct
  // preset compiles once with defaults and its class rule is injected.
  // `draw-in` / `assemble` cannot live in a stylesheet — they go
  // through `animin()`, as §10.3 requires for draw-in.
  const classSel = PRESET_NAMES.map((n) => `.an-${n}`).join(",");
  const classed: Element[] = [];
  if (scope.nodeType === 1) classed.push(scope as Element);
  classed.push(...Array.from(scope.querySelectorAll(classSel)));
  const seenPresets = new Set<string>();
  for (const el of classed) {
    if (el.hasAttribute(WIRED)) continue;
    for (const cls of Array.from(el.classList)) {
      if (!cls.startsWith("an-")) continue;
      const name = cls.slice(3);
      if (!PRESET_NAMES.includes(name)) continue;
      if (name === "draw-in" || name === "assemble") {
        try {
          animin(el, { preset: name });
          el.setAttribute(WIRED, "");
        } catch (err) {
          console.warn(
            `Animin: skipping ${describe(el)} — ${err instanceof Error ? err.message : String(err)}`,
          );
        }
        continue;
      }
      if (seenPresets.has(name)) continue;
      seenPresets.add(name);
      const cfg: AnimationConfig = { preset: name };
      inject(doc, cfg, compile(cfg, resolvePreset), `.an-${name}`);
    }
  }

  // Attribute elements (§10.2).
  const found: Element[] = [];
  if (scope.nodeType === 1 && (scope as Element).matches("[data-animin]")) {
    found.push(scope as Element);
  }
  found.push(...Array.from(scope.querySelectorAll("[data-animin]")));
  const items: Item[] = [];
  for (const el of found) {
    if (el.hasAttribute(WIRED)) continue;
    const value = el.getAttribute("data-animin") ?? "";
    if (isSequenceString(value)) {
      wireSequence(el, value);
      continue;
    }
    const parsed = parseAttributes(el);
    if (parsed.errors.length > 0) {
      for (const e of parsed.errors) {
        console.warn(
          `Animin: skipping ${describe(el)} — ${attrName(e.field)}: ${e.message}`,
        );
      }
      continue;
    }
    items.push({ el, config: parsed.config, stagger: parsed.stagger });
  }

  // Stagger (§5.2): elements sharing one config (and one gap / from)
  // are one config targeting N elements — group by the config, then
  // offset each element's delay in document order.
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = canonicalJson({
      c: item.config,
      g: item.stagger?.gap ?? null,
      f: item.stagger?.from ?? "first",
    });
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const n = group.length;
    const gapMs =
      group[0].stagger?.gap === undefined
        ? 0
        : (parseTime(group[0].stagger.gap) ?? 0);
    const from = group[0].stagger?.from ?? "first";
    group.forEach((item, i) => {
      wire(item, gapMs === 0 ? 0 : staggerOffset(i, gapMs, from, n));
    });
  }
}
