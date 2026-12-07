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
// `data-animin-wired`, so re-scanning is safe.

import { AniminError } from "./errors";
import {
  canonicalJson,
  compile,
  type CompiledAnimation,
} from "./compile";
import { PRESET_NAMES } from "./preset-meta";
import { animin } from "./playback";
import { resolvePreset } from "./registry";
import { wireTrigger } from "./triggers";
import type {
  AnimationConfig,
  KeyframeEntry,
  PrimitiveConfig,
  StaggerConfig,
  TriggerConfig,
} from "./types";
import { parseTime, validate } from "./validate";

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

/** `<div data-animin="fade-up">` — what a warning names (§10.2). */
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
 */
function classRule(selector: string, c: CompiledAnimation): string {
  const t = c.timing;
  return (
    `${selector}{animation-name:${c.name};` +
    `animation-duration:var(--an-duration,${t.duration}ms);` +
    `animation-delay:var(--an-delay,${t.delay}ms);` +
    `animation-timing-function:linear;` +
    `animation-iteration-count:var(--an-iterations,${iter(t)});` +
    `animation-direction:${t.direction};animation-fill-mode:${t.fill}}`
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
function needsWaapi(config: AnimationConfig): boolean {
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
  const prevBox = style.getPropertyValue("transform-box");
  const prevOrigin = style.getPropertyValue("transform-origin");
  const svg = el.namespaceURI === "http://www.w3.org/2000/svg";
  const hasTransform = compiled.keyframes.some((kf) => "transform" in kf);
  const applyOrigin = (): void => {
    if (svg && hasTransform) {
      style.setProperty("transform-box", "fill-box");
      style.setProperty("transform-origin", compiled.origin ?? "center");
    } else if (compiled.origin !== undefined) {
      style.setProperty("transform-origin", compiled.origin);
    }
  };
  const restoreOrigin = (): void => {
    style.setProperty("transform-box", prevBox);
    style.setProperty("transform-origin", prevOrigin);
  };
  const cls = compiled.name;
  const add = (): void => {
    applyOrigin();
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
    restoreOrigin();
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

/** Stagger offset in gap units (§5.2), mirroring playback's math. */
function staggerOffset(i: number, n: number, from: string): number {
  if (from === "last") return n - 1 - i;
  if (from === "center") return Math.floor(Math.abs(i - (n - 1) / 2));
  if (from === "edges") return Math.min(i, n - 1 - i);
  return i;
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
    if (needsWaapi(config)) {
      animin(el, cfg);
    } else {
      const compiled = compile(config, resolvePreset);
      // A custom preset resolving to a length dashoffset is WAAPI-only
      // too — the config alone cannot tell; the keyframes can.
      const dashLength = compiled.keyframes.some((kf) =>
        Object.values(kf).some((v) => v === "length"),
      );
      if (dashLength) animin(el, cfg);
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

  // Preset classes (§10.3): one query for all 25 names; each distinct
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
      wire(item, gapMs === 0 ? 0 : staggerOffset(i, n, from) * gapMs);
    });
  }
}
