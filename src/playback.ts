// Animin — playback + composition (spec §5, §9.1, §9.2) + triggers (§6)
// + SVG handling (§11).
//
// First time Animin actually moves something on screen: the public
// `animin()` entry point plus `sequence()` / `Timeline`. What exists:
// validate (step 2) → compile (step 3) → triggers (§6, step 6) → play
// via WAAPI, returning the native `Animation` (only `Timeline` is
// custom, §9.2). A config carrying a trigger no longer plays
// immediately — `load` plays at once, `manual` only when the caller
// starts it, and the other five types fire on their condition.
//
// What this step does NOT do: `scan()` / the declarative surface
// (step 10). Reduced motion (§12, step 8) is honoured here: the
// compiler degrades per the §12 table (see `src/compile.ts`). SVG `transform-origin` /
// `fill-box` handling (§11) lives here because it needs the target
// element, which the compiler never sees — and so does `assemble`
// (§11), which expands over the target's children, which only
// playback sees. Presets resolve through the registry (step 9):
// `makeAnim` passes its `resolvePreset` into the compiler, and
// `assemble` expands through the `fade-up` preset by name, not an
// inlined copy of its definition.

import { AniminError } from "./errors";
import { compile } from "./compile";
import { PRIMITIVES, primitiveByWaapi } from "./primitives";
import { resolvePreset } from "./registry";
import {
  mergeEventOverrides,
  wireTrigger,
  type TriggerActions,
  type TriggerHandle,
} from "./triggers";
import type {
  AnimationConfig,
  SequenceConfig,
  StaggerConfig,
  Step,
  TriggerConfig,
} from "./types";
import { parseTime, totalDuration, validate } from "./validate";

/** The one custom object in the API (spec §9.2). */
export interface Timeline {
  play(): void;
  pause(): void;
  reverse(): void;
  cancel(): void;
  finish(): void;
  /** ms, computed (§3.3 Rule L) — never declared. */
  readonly totalDuration: number;
  /** Native animations, in step order. */
  readonly animations: Animation[];
  /** Resolves when all steps finish (or are cancelled). */
  readonly finished: Promise<void>;
}

/** One scheduled leaf animation inside a timeline. */
interface Rec {
  anim: Animation;
  el: Element;
  cfg: AnimationConfig;
  owner: object | null;
}

/** Validate and throw the first error (§3.4, §9.1). */
function throwFirst(config: unknown): void {
  const { valid, errors } = validate(config);
  if (!valid) throw errors[0];
}

/** An element, duck-typed by nodeType so no DOM global is needed. */
const isEl = (v: unknown): v is Element =>
  typeof v === "object" &&
  v !== null &&
  (v as Element).nodeType === 1;

/** Resolve a target argument to elements (§9.1). */
function resolveTargets(target: unknown, fallback?: unknown): Element[] {
  const t = target ?? fallback;
  let els: Element[] = [];
  if (typeof t === "string") {
    els =
      typeof document !== "undefined"
        ? Array.from(document.querySelectorAll(t))
        : [];
  } else if (isEl(t)) {
    els = [t];
  } else if (
    t !== null &&
    typeof t === "object" &&
    typeof (t as ArrayLike<Element>).length === "number"
  ) {
    els = Array.from(t as ArrayLike<Element>);
  }
  els = els.filter(isEl);
  if (els.length === 0) {
    throw new AniminError({
      code: "ANIMIN_UNKNOWN_TARGET",
      field: "target",
      received: typeof t === "string" ? t : t === undefined ? undefined : String(t),
      expected: "a CSS selector matching at least one element, or an element",
      fix:
        typeof t === "string"
          ? `Check the selector "${t}" — nothing on the page matches it.`
          : "Pass an element, an array of elements, or a selector that matches.",
    });
  }
  return els;
}

/** The running Animin animation per target (§5.3 interruption). */
const active = new WeakMap<Element, { anim: Animation; owner: object | null }>();
/** Inline-style cleanup per animation (idempotent — see makeAnim). */
const cleanups = new WeakMap<Animation, () => void>();

/**
 * Interrupt the running animation on a target, if any (§5.3). Same-owner
 * animations (steps of one timeline) never interrupt each other; a
 * finished/idle animation is left alone. The old animation's inline
 * styles are restored synchronously — the `cancel` event fires async in
 * real browsers, so relying on it would let the restore land after the
 * new animation's setup.
 */
function interruptFor(
  el: Element,
  cfg: AnimationConfig,
  owner: object | null,
): void {
  const cur = active.get(el);
  // Same-owner animations (steps of one timeline) never interrupt each
  // other; a standalone `animin()` call has no owner, so it always
  // interrupts what is running (§5.3).
  if (cur === undefined || (cur.owner !== null && cur.owner === owner)) return;
  const { anim } = cur;
  if (anim.playState !== "running" && anim.playState !== "paused") return;
  if (cfg.interrupt === "finish") anim.finish();
  else anim.cancel();
  cleanups.get(anim)?.();
  active.delete(el);
}

/**
 * Interrupt the running animation on a target, unless it is `except`
 * (§5.3). A finished/idle animation is left alone. Shared by
 * `animin()`'s fire path and assemble (§11): both must interrupt a
 * *different* animation on the same element, never their own.
 */
function interruptOther(
  el: Element,
  cfg: AnimationConfig,
  except: Animation,
): void {
  const cur = active.get(el);
  if (cur === undefined || cur.anim === except) return;
  if (cur.anim.playState !== "running" && cur.anim.playState !== "paused")
    return;
  if (cfg.interrupt === "finish") cur.anim.finish();
  else cur.anim.cancel();
  cleanups.get(cur.anim)?.();
  active.delete(el);
}

/**
 * Stagger offset (in gap units) for element `i` of `n` (§5.2): `first` is
 * document order; `last` reverses it; `center` starts from the middle
 * element(s) outward (offsets 0, 1, 1, 2, 2, …); `edges` starts from the
 * outermost inward.
 */
function staggerOff(i: number, n: number, from: string): number {
  if (from === "last") return n - 1 - i;
  if (from === "center") return Math.floor(Math.abs(i - (n - 1) / 2));
  if (from === "edges") return Math.min(i, n - 1 - i);
  return i;
}

let warnedNoWaapi = false;

/**
 * No-WAAPI fallback (§9.4): `Element.animate` is missing, so apply the
 * `to` state immediately as inline styles, resolve `finished` at once,
 * and warn once per page load. Never a crash, never a half-animated
 * element. The returned stub honours the `Animation` control surface
 * (`cancel` restores the snapshot and fires the `cancel` event).
 */
function fallbackAnim(
  el: Element,
  keyframes: Keyframe[],
  restore: () => void,
): Animation {
  const style = (el as HTMLElement).style;
  const last = keyframes[keyframes.length - 1];
  const snap: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(last)) {
    if (k === "offset" || k === "easing") continue;
    const css = primitiveByWaapi(k)?.css ?? k;
    snap.push([css, style.getPropertyValue(css)]);
    style.setProperty(css, String(v));
  }
  if (!warnedNoWaapi) {
    warnedNoWaapi = true;
    console.warn(
      "Animin: Element.animate is not available — applying the end state immediately.",
    );
  }
  const listeners = new Map<string, Array<() => void>>();
  let cancelled = false;
  const stub = {
    playState: "finished",
    currentTime: null,
    playbackRate: 1,
    finished: Promise.resolve(),
    play() {},
    pause() {},
    reverse() {},
    finish() {},
    cancel() {
      if (cancelled) return;
      cancelled = true;
      for (const [k, v] of snap) style.setProperty(k, v);
      restore();
      stub.playState = "idle";
      for (const fn of listeners.get("cancel") ?? []) fn();
    },
    addEventListener(type: string, fn: () => void) {
      const arr = listeners.get(type) ?? [];
      arr.push(fn);
      listeners.set(type, arr);
    },
    removeEventListener(type: string, fn: () => void) {
      const arr = listeners.get(type);
      if (arr !== undefined) {
        listeners.set(
          type,
          arr.filter((f) => f !== fn),
        );
      }
    },
  };
  return stub as unknown as Animation;
}

/**
 * Create (and, unless `paused`, play) one animation on one element.
 * Writes the compiled `--an-*` variables, applies the SVG
 * transform-origin handling (§11 — the compiler never sees the target),
 * measures `stroke-dashoffset: "length"` at play time (§11 — the
 * compiler passes it through as a string), and registers the idempotent
 * inline-style cleanup that `cancel()` runs. `start` is the WAAPI delay
 * offset of this animation within its timeline (0 for a lone `animin()`
 * call); the config's own delay stays inside the timing, per §5.1.
 */
function makeAnim(
  el: Element,
  cfg: AnimationConfig,
  owner: object | null,
  start: number,
  paused: boolean,
): Rec {
  const compiled = compile(cfg, resolvePreset);
  const style = (el as HTMLElement).style;
  let keyframes = compiled.keyframes;

  // Inline-style snapshot: cancel() restores the pre-animation state
  // (§5.3) — variables persist as harmless inert state, everything else
  // goes back. Captured before anything is written.
  const prevBox = style.getPropertyValue("transform-box");
  const prevOrigin = style.getPropertyValue("transform-origin");
  const prevDash = style.getPropertyValue("stroke-dasharray");
  const restore = () => {
    style.setProperty("transform-box", prevBox);
    style.setProperty("transform-origin", prevOrigin);
    style.setProperty("stroke-dasharray", prevDash);
  };

  for (const [k, v] of Object.entries(compiled.variables)) {
    style.setProperty(k, v);
  }

  // SVG transform origin (§11): an uncorrected `scale` on a `<path>`
  // scales it away from the canvas corner. The compiler sets nothing
  // here — it never sees the target. An explicit `origin` (§3.1 Rule N)
  // wins over the centre default on SVG (fill-box still applies, so a
  // percentage origin resolves against the shape, not the viewport),
  // and is the only origin an HTML target gets — its defaults are
  // already sane. Without a transform primitive the origin is inert,
  // so an explicit origin on a non-transform animation is set and
  // restored like any other inline style.
  const svg = el.namespaceURI === "http://www.w3.org/2000/svg";
  const origin = cfg.origin;
  if (svg && keyframes.some((kf) => "transform" in kf)) {
    style.setProperty("transform-box", "fill-box");
    style.setProperty("transform-origin", origin ?? "center");
  } else if (origin !== undefined) {
    style.setProperty("transform-origin", origin);
  }

  // Draw-in length (§11): `stroke-dashoffset: "length"` is measured at
  // play time via `getTotalLength()`; the dasharray is set to the same
  // length so the offset animates `length → 0`. A non-geometry target
  // cannot be measured — the §11 error, not a silent zero. The key is
  // the WAAPI property name (`strokeDashoffset`), not the CSS one:
  // compiled keyframes carry WAAPI names.
  const dashKey = PRIMITIVES["stroke-dashoffset"].waapi;
  const kf0 = keyframes as unknown as Array<Record<string, unknown>>;
  if (kf0.some((kf) => kf[dashKey] === "length")) {
    const measure = (el as unknown as { getTotalLength?: unknown })
      .getTotalLength;
    if (typeof measure !== "function") {
      throw new AniminError({
        code: "ANIMIN_UNSUPPORTED",
        field: "target",
        received: (el as Element).tagName,
        expected: "an SVG geometry element (path, circle, rect, …)",
        fix: "draw-in needs a path, circle, rect, or other SVG geometry element. Apply it to the shape itself, or use assemble on the group.",
      });
    }
    const length = (measure as () => number).call(el);
    style.setProperty("stroke-dasharray", String(length));
    keyframes = keyframes.map((kf) =>
      (kf as unknown as Record<string, unknown>)[dashKey] === "length"
        ? { ...kf, [dashKey]: length }
        : kf,
    );
  }

  const timing = compiled.timing;
  const options: KeyframeAnimationOptions = {
    duration: timing.duration,
    delay: start + timing.delay,
    easing: timing.easing,
    iterations:
      timing.iterations === "infinite" ? Infinity : timing.iterations,
    direction: timing.direction,
    fill: timing.fill,
  };

  let anim: Animation;
  if (typeof (el as Element).animate === "function") {
    anim = el.animate(keyframes, options);
    if (paused) anim.pause();
  } else {
    anim = fallbackAnim(el, keyframes, restore);
  }

  // Idempotent cleanup: the `cancel` event fires async in real browsers,
  // so interrupt paths also call it synchronously (see interruptFor).
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    restore();
  };
  cleanups.set(anim, cleanup);
  anim.addEventListener("cancel", () => {
    cleanup();
    if (active.get(el)?.anim === anim) active.delete(el);
  });
  return { anim, el, cfg, owner };
}

/**
 * A finished no-op Animation (§11): assemble on a container with no
 * element children plays nothing, but `animin()` must still return an
 * `Animation` — and throwing would contradict the spec ("not an
 * error"). Control calls are no-ops; `finished` is already resolved.
 */
function finishedStub(): Animation {
  const noop = (): void => {};
  return {
    playState: "finished",
    currentTime: null,
    playbackRate: 1,
    finished: Promise.resolve(),
    play: noop,
    pause: noop,
    reverse: noop,
    finish: noop,
    cancel: noop,
    addEventListener: noop,
    removeEventListener: noop,
  } as unknown as Animation;
}

/**
 * Assemble (§11, §8.5): `preset: "assemble"` on a container expands to
 * a parallel stagger of `fade-up` over the container's element children
 * (document order — `.children` is exactly the element children, so
 * non-element children are skipped by construction), each starting
 * `i × gap` after the previous (gap default 80). Implemented here, not
 * via `sequence()`: step targets only accept selector strings (§3.3
 * validation), so child Elements cannot be sequence steps — but each
 * child still gets the same WAAPI-delay scheduling `sequence()` uses
 * (`makeAnim`'s `start` offset), and the trigger wires to the container
 * so one trigger gates the whole assemble.
 *
 * The child config is the `fade-up` preset by name (§8.1), resolved
 * through the registry at compile time — the definition lives in
 * `src/presets/fade-up.ts`, not here (step 9 replaced the inline copy
 * that used to live in this function). The assemble config's timing
 * overrides pass through (Rule E) and `gap` is the stagger. `mode` is
 * ignored: assemble is direction-neutral and its children always fade
 * up. Event overrides are ignored, as for sequences (step 6). Returns
 * the first child's Animation (multi-target `animin()` returns the
 * first); a container with no element children warns and returns a
 * finished stub — never an error, the markup may be populated later.
 */
function assembleOn(
  el: Element,
  config: AnimationConfig,
  t: TriggerConfig,
): Animation {
  const children = Array.from(el.children);
  if (children.length === 0) {
    console.warn(
      "Animin: assemble target has no element children — nothing to play.",
    );
    return finishedStub();
  }
  const gap = parseTime(config.gap) ?? 80;
  // Only set the keys that are defined — a bare child config stays
  // honest about what the author asked for (same rule as `sequence()`'s
  // config building). The child is the fade-up preset, not an effects
  // list: `distance` stays the definition default (24), since `distance`
  // is not an assemble parameter (§8.5).
  const childCfg: AnimationConfig = {
    preset: "fade-up",
    duration: config.duration ?? 600,
    easing: config.easing ?? "smooth",
  };
  if (config.delay !== undefined) childCfg.delay = config.delay;
  if (config.iterations !== undefined)
    childCfg.iterations = config.iterations;
  if (config.direction !== undefined) childCfg.direction = config.direction;
  if (config.fill !== undefined) childCfg.fill = config.fill;
  if (config.interrupt !== undefined) childCfg.interrupt = config.interrupt;
  // Reduced motion (§12) is a property of the animation, not of the
  // composition: each child degrades by its own compile, so the
  // parent's mode must reach the child configs — or an assemble would
  // animate at full motion under a preference that asked for none.
  if (config.reducedMotion !== undefined)
    childCfg.reducedMotion = config.reducedMotion;
  const recs = children.map((child, i) =>
    makeAnim(child, childCfg, null, i * gap, true),
  );
  // Click/event re-fires restart from the `from` state (§6); the other
  // triggers resume from the current position — same rule as `animin()`.
  const restartOnRefire = t.type === "click" || t.type === "event";
  let started = false;
  const fire = () => {
    for (const rec of recs) {
      interruptOther(rec.el, config, rec.anim);
      const a = rec.anim;
      if (
        restartOnRefire &&
        started &&
        (a.playState === "running" || a.playState === "paused")
      ) {
        if (config.interrupt === "finish") a.finish();
        else a.currentTime = 0;
      }
      a.play();
      active.set(rec.el, { anim: a, owner: null });
    }
    started = true;
  };
  const actions: TriggerActions = {
    fire,
    reverse() {
      if (started) for (const r of recs) r.anim.reverse();
    },
    reset() {
      for (const r of recs) {
        r.anim.pause();
        r.anim.currentTime = 0;
      }
    },
    cancel() {
      for (const r of recs) r.anim.cancel();
    },
  };
  const handle = wireTrigger(el, t, actions);
  // §6 + §9.4: cancel() disconnects the in-view observer — as in
  // `animin()`, one listener per leaf.
  if (t.type === "in-view") {
    for (const r of recs)
      r.anim.addEventListener("cancel", () => handle.disconnect());
  }
  // `manual` never fires, so its animations are registered here, or a
  // later call could never interrupt them (§5.3) — as in `animin()`.
  if (t.type === "manual") {
    for (const r of recs) active.set(r.el, { anim: r.anim, owner: null });
  }
  if (t.type === "load") fire();
  return recs[0].anim;
}

/**
 * Play one animation (spec §9.1): validate (throw first error, §3.4) →
 * resolve targets → compile (§4.3) → apply the trigger (§6) or play
 * immediately for `load`. The animation is created paused and the
 * trigger starts it: `load` fires at once, `manual` never fires on
 * its own, and the other five types fire on their condition. The
 * interruption (§5.3) happens at fire time, not at setup — a trigger
 * that never fires must not cancel a running animation.
 *
 * `preset: "assemble"` (§11) expands instead: the target is a container
 * and its element children each get `fade-up` in a parallel stagger
 * (see `assembleOn`); the return is still the first child's Animation.
 *
 * Returns the native WAAPI `Animation` for a single target, or the
 * first animation when several targets share one config (each target
 * gets its own; multi-target control belongs to a sequence). An
 * `event` run with overrides replaces the live animation with a fresh
 * one for that run only, so the returned reference can go stale —
 * the trigger, not the reference, owns the later runs.
 */
export function animin(
  target: Element | Element[] | NodeListOf<Element> | string,
  config: AnimationConfig,
): Animation {
  if (
    typeof config === "object" &&
    config !== null &&
    "steps" in (config as Record<string, unknown>)
  ) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "config",
      received: "a sequence",
      expected: "a single animation config",
      fix: "Use sequence() for steps, or pass one animation config to animin().",
    });
  }
  throwFirst(config);
  const els = resolveTargets(target, config.target);
  const t = config.trigger ?? { type: "load" };
  // Click/event re-fires restart from the `from` state (§6); the other
  // triggers resume from the current position.
  const restartOnRefire = t.type === "click" || t.type === "event";
  let first: Animation | undefined;
  for (const el of els) {
    // Assemble (§11, §8.5) is a composition, not one animation: it
    // expands to a parallel stagger over the target's element children.
    // Rule A: explicit `effects` win over the preset, so a config
    // carrying both is not an assemble.
    if (
      config.preset === "assemble" &&
      !(Array.isArray(config.effects) && config.effects.length > 0)
    ) {
      first ??= assembleOn(el, config, t);
      continue;
    }
    const rec = makeAnim(el, config, null, 0, true);
    // `active` is written at fire time, not at setup: fire() tells a
    // *different* animation apart from ours by what `active` holds, so
    // registering ours early would hide the animation it must
    // interrupt. The exception is `manual` — it never fires, so its
    // animation is registered here, or a later call could never
    // interrupt it (§5.3).
    if (t.type === "manual") active.set(el, { anim: rec.anim, owner: null });
    // Live state: the animation the trigger currently drives. An
    // event run with overrides replaces it with a fresh animation.
    const live = { anim: rec.anim, started: false };
    const fire = (overrides?: unknown) => {
      // Interrupt a *different* animation on this target (§5.3).
      interruptOther(el, config, live.anim);
      if (overrides !== undefined) {
        const eff = mergeEventOverrides(config, overrides);
        if (eff !== config) {
          // A fresh animation for this run only; retire the current
          // one per the interrupt rule. Created paused — fire()
          // starts it below, like every other run.
          if (
            live.anim.playState === "running" ||
            live.anim.playState === "paused"
          ) {
            if (config.interrupt === "finish") live.anim.finish();
            else live.anim.cancel();
            cleanups.get(live.anim)?.();
          }
          const fresh = makeAnim(el, eff, null, 0, true);
          live.anim = fresh.anim;
        }
      }
      const a = live.anim;
      // Restart via `currentTime = 0`, not cancel(): a cancel would
      // fire the `cancel` event and disconnect an in-view observer
      // (§6, §9.4), and the restart must keep the trigger wired.
      // Only restart an animation that has actually started — a
      // paused-but-never-played one just plays.
      if (
        restartOnRefire &&
        live.started &&
        (a.playState === "running" || a.playState === "paused")
      ) {
        if (config.interrupt === "finish") a.finish();
        else a.currentTime = 0;
      }
      a.play();
      live.started = true;
      active.set(el, { anim: a, owner: null });
    };
    const actions: TriggerActions = {
      fire,
      reverse() {
        if (live.started) live.anim.reverse();
      },
      reset() {
        live.anim.pause();
        live.anim.currentTime = 0;
      },
      cancel() {
        live.anim.cancel();
      },
    };
    const handle = wireTrigger(el, t, actions);
    // §6 + §9.4: cancel() disconnects the in-view observer. (Hover /
    // focus / click / event listeners stay wired: their own fire paths
    // cancel the previous run as part of normal operation, so
    // disconnecting there would make the trigger single-use.)
    if (t.type === "in-view") {
      rec.anim.addEventListener("cancel", () => handle.disconnect());
    }
    if (t.type === "load") fire();
    first ??= live.anim;
  }
  return first as Animation;
}

/**
 * Schedule steps into leaf animations, mirroring the validator's
 * `totalDuration` math (spec §3.3 Rule L) so `timeline.totalDuration`
 * is exactly the time the last animation finishes. Serial: step *n+1*
 * starts when step *n* finishes (its `duration × iterations + delay`),
 * plus `i × gap`; a step's `at` is an absolute offset that never starts
 * a step before the previous one finishes. Parallel: `at + i × gap`.
 * A nested sequence is one step whose duration is its own total.
 * Step-level stagger is always `i × gap` (Rule K); `from` re-sorts only
 * the elements *within* a step (§5.2).
 */
function scheduleSteps(
  steps: Step[],
  mode: "serial" | "parallel",
  stagger: StaggerConfig | undefined,
  target: Element | string | undefined,
  base: number,
  owner: object,
  out: Rec[],
): void {
  const gap = stagger !== undefined ? (parseTime(stagger.gap) ?? 80) : 0;
  const from = stagger?.from ?? "first";
  const serial = mode !== "parallel";
  let cursor = base;
  steps.forEach((step, i) => {
    const at = step.at !== undefined ? (parseTime(step.at) ?? 0) : null;
    const stepDur = totalDuration(step.config);
    let start: number;
    if (serial) {
      start = (at !== null ? Math.max(cursor, base + at) : cursor) + i * gap;
      cursor = Math.max(cursor, start + stepDur);
    } else {
      start = base + (at ?? 0) + i * gap;
    }
    if ("steps" in step.config) {
      // A cast, not a narrowing: AnimationConfig's `[param: string]`
      // index signature defeats `in` narrowing, so the compiler cannot
      // tell the two apart here — validation already did.
      const nested = step.config as SequenceConfig;
      scheduleSteps(
        nested.steps,
        nested.mode ?? "serial",
        nested.stagger,
        target,
        start,
        owner,
        out,
      );
    } else {
      const els = resolveTargets(step.target, target);
      els.forEach((el, j) => {
        const off =
          stagger !== undefined ? staggerOff(j, els.length, from) * gap : 0;
        out.push(
          makeAnim(el, step.config as AnimationConfig, owner, start + off, true),
        );
      });
    }
  });
}

/**
 * Build a timeline (spec §9.2): `sequence(steps, options?)`. The
 * animations are created paused — with each step's WAAPI delay set to
 * its computed start offset, so `play()` starts every clock at once
 * and the delays do the scheduling. `options.target` is the default
 * target for steps that omit one; `options.trigger` is the sequence
 * trigger (only the outermost is honoured, §5.4).
 *
 * Trigger behaviour: no trigger → paused, the caller starts it with
 * `play()` (step-5 behaviour, pinned by tests); explicit `load` →
 * auto-plays before returning (the page is loaded by the time JS
 * calls `sequence()`); other triggers → wired to `options.target` if
 * it is an element / selector, else the first step's first element.
 * A sequence trigger fires / reverses / resets / cancels the whole
 * timeline; `event` overrides are ignored for sequences (fire as-is).
 * `tl.cancel()` disconnects the trigger (§9.4), and for `in-view` a
 * leaf cancel disconnects the observer too (§6).
 */
export function sequence(
  steps: Step[],
  options?: {
    mode?: "serial" | "parallel";
    stagger?: StaggerConfig;
    target?: Element | string;
    trigger?: TriggerConfig;
  },
): Timeline {
  // Only set the keys that are defined: the validator treats a present
  // `trigger: undefined` as an invalid trigger object, so a bare
  // `options` object must not plant undefined keys.
  const seq: SequenceConfig = { steps };
  if (options?.mode !== undefined) seq.mode = options.mode;
  if (options?.stagger !== undefined) seq.stagger = options.stagger;
  if (options?.trigger !== undefined) seq.trigger = options.trigger;
  throwFirst(seq);
  const owner: object = {};
  const recs: Rec[] = [];
  scheduleSteps(
    steps,
    seq.mode ?? "serial",
    seq.stagger,
    options?.target,
    0,
    owner,
    recs,
  );
  const anims = recs.map((r) => r.anim);
  const serial = seq.mode !== "parallel";
  const t = seq.trigger;
  // Click/event re-fires restart from the `from` state (§6); the other
  // triggers resume from the current position.
  const restartOnRefire = t !== undefined && (t.type === "click" || t.type === "event");
  // Guard for trigger-driven reverse(): never reverse an idle timeline
  // (a native Animation.reverse() on an idle animation is a no-op
  // anyway, and reversing a never-started timeline would move it
  // backwards from its `from` state). `tl.reverse()` itself stays
  // unguarded — step-5 tests call it on a paused timeline and expect
  // the leaf reverse() calls to happen.
  let started = false;
  let handle: TriggerHandle | undefined;
  const tl: Timeline = {
    play() {
      for (const r of recs) {
        interruptFor(r.el, r.cfg, owner);
        r.anim.play();
        active.set(r.el, { anim: r.anim, owner });
      }
      started = true;
    },
    pause() {
      for (const r of recs) r.anim.pause();
    },
    reverse() {
      // Serial: reverse() reverses step order; parallel: all at once (§9.2).
      const list = serial ? [...recs].reverse() : recs;
      for (const r of list) r.anim.reverse();
    },
    cancel() {
      for (const r of recs) {
        r.anim.cancel();
        cleanups.get(r.anim)?.();
        if (active.get(r.el)?.anim === r.anim) active.delete(r.el);
      }
      handle?.disconnect();
    },
    finish() {
      for (const r of recs) r.anim.finish();
    },
    totalDuration: totalDuration(seq),
    animations: anims,
    // Resolves when every step has finished — a cancelled step settles
    // the promise instead of rejecting it (§9.2: "resolves when all
    // steps finish").
    finished: Promise.all(
      anims.map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
  };
  if (t !== undefined && t.type !== "load" && t.type !== "manual") {
    // The trigger element: options.target when it names one, else the
    // first step's first element.
    let triggerEl: Element | undefined;
    if (options?.target instanceof Element) triggerEl = options.target;
    else if (typeof options?.target === "string")
      triggerEl =
        document.querySelector(options.target) ?? recs[0]?.el;
    else triggerEl = recs[0]?.el;
    if (triggerEl !== undefined) {
      const fire = () => {
        if (restartOnRefire && started) {
          // Restart via `currentTime = 0`, not cancel(): a cancel
          // would fire the `cancel` event and disconnect an in-view
          // observer (§6, §9.4), and the restart must keep the
          // trigger wired. Only restart a timeline that has actually
          // started — a paused-but-never-played one just plays.
          const interrupt = recs[0]?.cfg.interrupt ?? "cancel";
          for (const r of recs) {
            if (
              r.anim.playState === "running" ||
              r.anim.playState === "paused"
            ) {
              if (interrupt === "finish") r.anim.finish();
              else r.anim.currentTime = 0;
            }
          }
        }
        tl.play();
      };
      handle = wireTrigger(triggerEl, t, {
        fire,
        reverse() {
          if (started) tl.reverse();
        },
        reset() {
          tl.pause();
          for (const r of recs) r.anim.currentTime = 0;
        },
        cancel() {
          tl.cancel();
        },
      });
      if (t.type === "in-view") {
        for (const r of recs)
          r.anim.addEventListener("cancel", () => handle?.disconnect());
      }
    }
  }
  if (t?.type === "load") tl.play();
  return tl;
}
