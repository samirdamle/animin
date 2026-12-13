// Animin — coverflow helper (spec §9.6, #109).
//
// Multi-card 3D perspective layout: the active card faces the viewer
// flat (`rotateY(0)`), side cards are pushed back in depth and rotated
// around the vertical axis. The host owns carousel state and input —
// buttons, keyboard, click, routing, autoplay — and calls
// `coverflow(container, { active })` whenever the active index
// changes; Animin owns the motion. The helper adds no event listeners,
// is not a carousel component, and has no drag physics.
//
// Each card animates through the one compiler (`animin()` with
// translate + tilt + scale + opacity effects), so easing, validation,
// and the locked 3D transform order are shared with every other
// surface. Perspective is per-card (`perspective()` in each card's
// transform, from the tilt primitive): the prototype rendered it
// against container `perspective` + `preserve-3d` in Chromium and
// measured 0 differing pixels (the cards share the stage centre, so
// the perspective origins coincide) — per-card then wins because it
// mutates no host layout, survives `overflow: hidden` on the stage
// (which forces `preserve-3d` flat), and reuses the compiler instead
// of hand-building keyframes.
//
// Re-calling with a new `active` animates from the cards' current
// positions: the in-flight run is sampled (progress × easing over the
// stored from/to states) before it is cancelled, so a mid-flight
// change of mind never snaps back to a stale target. `cancel()`
// freezes the sampled positions through the target-effect module
// (`src/target.ts`, #144) — it owns the inline transform/opacity
// writes, the origin decision, and the restore the next call runs.

import { AniminError } from "./errors";
import { isEasingValue, isKnownEasing, resolveEasing } from "./easings";
import { prefersReducedMotion } from "./compile";
import { animin, cancelAnim } from "./playback";
import { renderTiltTransform } from "./primitives";
import { applyTargetEffect } from "./target";
import type { AnimationConfig, EasingName } from "./types";

/** Options for `coverflow()` (spec §9.6). Only `active` is required. */
export interface CoverflowOptions {
  /** Index of the centre card. Out-of-range values clamp with a warning. */
  active: number;
  /** rotateY degrees at offset ±1 (capped at ±60 in the layout). Default 45. */
  angle?: number;
  /** Perspective px for every card. Default 1000. */
  perspective?: number;
  /** Horizontal step per offset, as a fraction of card width. Default 0.55. */
  spacing?: number;
  /** Depth px pushed back per offset step. Default 140. */
  depth?: number;
  /** Scale multiplier per offset step. Default 0.88. */
  scale?: number;
  /** Opacity multiplier per offset step. Default 0.72. */
  opacity?: number;
  /** Max |offset| shown; beyond it cards hide. Default 3. */
  visible?: number;
  /** Transition duration ms. Default 600. */
  duration?: number;
  /** Easing name or raw CSS easing. Default "smooth". */
  easing?: EasingName | string;
  /**
   * Reduced-motion handling (§12): "auto" (default) reads the OS
   * preference per call and lays out flat/static when it is set;
   * "instant" forces that flat layout; "off" always animates in 3D.
   */
  reducedMotion?: "auto" | "instant" | "off";
}

/** The handle `coverflow()` returns — Timeline-shaped (§9.2, §9.6). */
export interface CoverflowHandle {
  /** Native animations, in card (DOM) order. */
  readonly animations: Animation[];
  /** Resolves when every card settles (finish or cancel). */
  readonly finished: Promise<void>;
  /** The transition duration in ms. */
  readonly totalDuration: number;
  /**
   * Stop the transition where it is: cards freeze at their current
   * positions (inline styles) instead of snapping to their natural
   * layout. A later `coverflow()` call animates from the freeze.
   */
  cancel(): void;
}

/** One card's layout state — the numbers the transition interpolates. */
interface CardState {
  x: number;
  y: number;
  depth: number;
  scale: number;
  opacity: number;
}

interface Run {
  anims: Animation[];
  /** The cards the run animated, parallel to `anims`/`from`/`to`. */
  cards: HTMLElement[];
  from: CardState[];
  to: CardState[];
  /**
   * Freeze restores from the target-effect module (#144) — one per
   * card on a frozen run, empty on a running/finished one. The
   * next call runs them before starting, so the author's inline
   * styles the freeze replaced come back.
   */
  restores: Array<() => void>;
  duration: number;
  /** Easing function for sampling the in-flight position. */
  ease: (p: number) => number;
  perspective: number;
  flat: boolean;
}

/** The last run per container — re-calls sample and replace it. */
const runs = new WeakMap<Element, Run>();
/** Original `tabindex` per card, before the helper first touched it. */
const origTab = new WeakMap<Element, string | null>();

const IDENTITY: CardState = { x: 0, y: 0, depth: 0, scale: 1, opacity: 1 };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

function fail(
  field: string,
  received: unknown,
  expected: string,
  fix: string,
): never {
  throw new AniminError({
    code: "ANIMIN_INVALID_CONFIG",
    field,
    received,
    expected,
    fix,
  });
}

const FIELDS = [
  "active", "angle", "perspective", "spacing", "depth", "scale",
  "opacity", "visible", "duration", "easing", "reducedMotion",
];

/** Validate options (§3.4 shape); returns them with defaults applied. */
function resolveOptions(options: unknown): Required<CoverflowOptions> {
  if (!isRecord(options)) {
    fail("options", options, "a coverflow options object", "Use coverflow(stage, { active: 0 }).");
  }
  for (const key of Object.keys(options)) {
    if (!FIELDS.includes(key)) {
      fail(key, options[key], `one of: ${FIELDS.join(", ")}`, `Remove "${key}" — coverflow has no such option.`);
    }
  }
  const o = options as Record<string, unknown>;
  if (!isNum(o.active)) {
    fail("active", o.active, "a finite number (the centre card index)", "Use active: 0.");
  }
  const num = (
    key: string,
    fallback: number,
    ok: (v: number) => boolean,
    expected: string,
    fix: string,
  ): number => {
    const v = o[key];
    if (v === undefined) return fallback;
    if (!isNum(v) || !ok(v)) fail(key, v, expected, fix);
    return v as number;
  };
  const angle = num("angle", 45, (v) => v >= 0 && v <= 180, "a number of degrees, 0–180", "Use angle: 45.");
  const perspective = num("perspective", 1000, (v) => v > 0, "a number of px > 0", "Use perspective: 1000.");
  const spacing = num("spacing", 0.55, (v) => v >= 0, "a number ≥ 0 (fraction of card width)", "Use spacing: 0.55.");
  const depth = num("depth", 140, (v) => v >= 0, "a number of px ≥ 0", "Use depth: 140.");
  const scale = num("scale", 0.88, (v) => v > 0, "a number > 0", "Use scale: 0.88.");
  const opacity = num("opacity", 0.72, (v) => v >= 0 && v <= 1, "a number, 0–1", "Use opacity: 0.72.");
  const visible = num("visible", 3, (v) => Number.isInteger(v) && v >= 0, "an integer ≥ 0", "Use visible: 3.");
  const duration = num("duration", 600, (v) => v >= 0 && v <= 60000, "a number of ms, 0–60000", "Use duration: 600.");
  let easing = "smooth";
  if (o.easing !== undefined) {
    if (
      typeof o.easing !== "string" ||
      (!isKnownEasing(o.easing) && !isEasingValue(o.easing))
    ) {
      fail("easing", o.easing, "a known easing name or CSS easing value", 'Use easing: "smooth".');
    }
    easing = o.easing as string;
  }
  let reducedMotion: Required<CoverflowOptions>["reducedMotion"] = "auto";
  if (o.reducedMotion !== undefined) {
    if (o.reducedMotion !== "auto" && o.reducedMotion !== "instant" && o.reducedMotion !== "off") {
      fail("reducedMotion", o.reducedMotion, '"auto", "instant", or "off"', 'Use reducedMotion: "auto".');
    }
    reducedMotion = o.reducedMotion;
  }
  return {
    active: o.active as number,
    angle, perspective, spacing, depth, scale, opacity, visible,
    duration, easing, reducedMotion,
  };
}

/** Cubic-bezier easing function (the CSS timing-function maths). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  return (p: number): number => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    // Bisection on x(t) = p — monotone for valid CSS beziers
    // (x1, x2 ∈ [0, 1] is enforced by the CSS grammar).
    let lo = 0;
    let hi = 1;
    let t = p;
    for (let i = 0; i < 24; i++) {
      const x = sampleX(t);
      if (Math.abs(x - p) < 1e-6) break;
      if (x < p) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

/** The easing function a resolved CSS easing value denotes. */
function easingFn(easing: string): (p: number) => number {
  const value = resolveEasing(easing);
  if (value === "linear") return (p) => p;
  if (value === "ease") return cubicBezier(0.25, 0.1, 0.25, 1);
  const bez = value.match(
    /^cubic-bezier\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)$/,
  );
  if (bez) {
    return cubicBezier(
      Number(bez[1]), Number(bez[2]), Number(bez[3]), Number(bez[4]),
    );
  }
  const steps = value.match(/^steps\(\s*(\d+)\s*(?:,\s*([a-z-]+)\s*)?\)$/);
  if (steps) {
    const n = Number(steps[1]);
    const start = steps[2] === "jump-start" || steps[2] === "start";
    return (p) =>
      p >= 1 ? 1 : Math.min(1, (Math.floor(p * n) + (start ? 1 : 0)) / n);
  }
  return (p) => p;
}

/** Target state for a card at `offset` from the centre (§9.6 maths). */
function targetState(
  offset: number,
  cardWidth: number,
  o: Required<CoverflowOptions>,
  flat: boolean,
): CardState {
  const a = Math.abs(offset);
  if (offset === 0) return { ...IDENTITY };
  return {
    x: offset * o.spacing * cardWidth,
    y: flat ? 0 : -Math.sign(offset) * Math.min(o.angle, 60),
    // Clamped to the tilt primitive's validated depth range.
    depth: flat ? 0 : Math.max(-2000, -a * o.depth),
    scale: o.scale ** a,
    opacity: a > o.visible ? 0 : o.opacity ** a,
  };
}

const lerpState = (from: CardState, to: CardState, p: number): CardState => ({
  x: from.x + (to.x - from.x) * p,
  y: from.y + (to.y - from.y) * p,
  depth: from.depth + (to.depth - from.depth) * p,
  scale: from.scale + (to.scale - from.scale) * p,
  opacity: from.opacity + (to.opacity - from.opacity) * p,
});

/**
 * Where the previous run's cards are right now: finished (or frozen)
 * runs sit at their `to` states; an in-flight run is sampled at its
 * eased progress. Cards the previous run never saw start at identity.
 */
function sampleCurrent(prev: Run | undefined, count: number): CardState[] {
  if (prev === undefined) {
    return Array.from({ length: count }, () => ({ ...IDENTITY }));
  }
  const anim = prev.anims[0];
  let p = 1;
  if (
    anim !== undefined &&
    (anim.playState === "running" || anim.playState === "paused") &&
    prev.duration > 0 &&
    typeof anim.currentTime === "number"
  ) {
    p = prev.ease(Math.min(1, Math.max(0, anim.currentTime / prev.duration)));
  }
  return Array.from({ length: count }, (_, i) => {
    const from = prev.from[i];
    const to = prev.to[i];
    if (from === undefined || to === undefined) return { ...IDENTITY };
    return p >= 1 ? { ...to } : lerpState(from, to, p);
  });
}

/** The per-card animation config: one compiler, locked 3D order. */
function cardConfig(
  from: CardState,
  to: CardState,
  o: Required<CoverflowOptions>,
  flat: boolean,
  duration: number,
): AnimationConfig {
  const effects: AnimationConfig["effects"] = [
    { name: "translate", from: { x: from.x, y: 0 }, to: { x: to.x, y: 0 } },
  ];
  if (!flat) {
    effects.push({
      name: "tilt",
      from: { y: from.y, perspective: o.perspective, depth: from.depth },
      to: { y: to.y, depth: to.depth },
    });
  }
  effects.push(
    { name: "scale", from: from.scale, to: to.scale },
    { name: "opacity", from: from.opacity, to: to.opacity },
  );
  return {
    effects,
    duration,
    easing: o.easing,
    fill: "both",
    // Coverflow reads the preference itself (§12): the compiler's
    // auto-degradation would drop translate/scale and un-lay-out the
    // cards, so the flat layout is built here instead.
    reducedMotion: "off",
  };
}

/**
 * Lay out `container`'s element children as a coverflow around
 * `options.active` (spec §9.6). Children are cards in DOM order; the
 * host positions them stacked/centred (CSS layout) and owns all
 * input. Invalid `active` clamps with one warning; an empty container
 * is a no-op with one warning; invalid options throw (§3.4).
 */
export function coverflow(
  container: Element,
  options: CoverflowOptions,
): CoverflowHandle {
  if (
    typeof container !== "object" ||
    container === null ||
    (container as Element).nodeType !== 1
  ) {
    fail("container", container, "an element whose children are the cards", "Use coverflow(stageElement, { active: 0 }).");
  }
  const o = resolveOptions(options);
  const cards = Array.from(container.children) as HTMLElement[];
  if (cards.length === 0) {
    console.warn("Animin: coverflow container has no element children — nothing to lay out.");
    return {
      animations: [],
      finished: Promise.resolve(),
      totalDuration: 0,
      cancel() {},
    };
  }
  const active = Math.min(
    cards.length - 1,
    Math.max(0, Math.round(o.active)),
  );
  if (active !== o.active) {
    console.warn(
      `Animin: coverflow active ${o.active} is out of range — clamped to ${active}.`,
    );
  }
  const flat =
    o.reducedMotion === "instant" ||
    (o.reducedMotion === "auto" && prefersReducedMotion());
  const duration = flat ? 0 : o.duration;
  // Card width is layout width (offsetWidth is untransformed); the
  // centre card is the reference so spacing is one consistent step.
  const cardWidth = cards[active].offsetWidth || cards[0].offsetWidth || 0;

  const prev = runs.get(container);
  const from = sampleCurrent(prev, cards.length);
  const to = cards.map((_, i) =>
    targetState(i - active, cardWidth, o, flat),
  );

  // Cancel the in-flight run before starting the new one — sampled
  // above, so the new run starts from the current positions.
  // cancelAnim also runs the old run's inline-style cleanup
  // synchronously (#144), and a frozen run's restores put the
  // author's inline styles back before the new run snapshots them.
  if (prev !== undefined) {
    prev.anims.forEach((anim, i) => cancelAnim(prev.cards[i], anim));
    for (const restore of prev.restores) restore();
  }

  const anims = cards.map((card, i) => {
    const offset = i - active;
    const hidden = Math.abs(offset) > o.visible;
    card.style.zIndex = String(cards.length - Math.abs(offset));
    card.style.pointerEvents = hidden ? "none" : "";
    if (hidden) card.setAttribute("aria-hidden", "true");
    else card.removeAttribute("aria-hidden");
    // Only the centre card is tabbable (§9.6); the host can override
    // after the call. Original tabindex is restored on the centre.
    if (!origTab.has(card)) origTab.set(card, card.getAttribute("tabindex"));
    if (offset === 0) {
      const orig = origTab.get(card);
      if (orig === null || orig === undefined) card.removeAttribute("tabindex");
      else card.setAttribute("tabindex", orig);
    } else if (
      card.hasAttribute("tabindex") ||
      /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(card.tagName)
    ) {
      card.setAttribute("tabindex", "-1");
    }
    return animin(card, cardConfig(from[i], to[i], o, flat, duration));
  });

  const run: Run = {
    anims,
    cards,
    from,
    to,
    restores: [],
    duration,
    ease: easingFn(o.easing),
    perspective: o.perspective,
    flat,
  };
  runs.set(container, run);

  return {
    animations: anims,
    finished: Promise.all(
      anims.map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
    totalDuration: duration,
    cancel() {
      // Freeze at the sampled current positions — a layout helper's
      // cancel must not snap cards back to their natural stack.
      if (runs.get(container) !== run) return;
      const frozen = sampleCurrent(run, cards.length);
      // Synchronous cleanup first (#144): the old run's origin
      // restore must land before the freeze snapshots inline styles.
      anims.forEach((anim, i) => cancelAnim(cards[i], anim));
      // The freeze itself is the target-effect module's (#144): it
      // decides the origin (tilt centre, or none when flat) and
      // writes the frozen transform/opacity inline; its restores
      // run on the next call. Coverflow only samples the state.
      const restores = cards.map((card, i) => {
        const s = frozen[i];
        const kf: Keyframe = {
          transform: flat
            ? `translate(${s.x}px, 0px) scale(${s.scale})`
            : renderTiltTransform(
                { y: s.y, perspective: o.perspective, depth: s.depth },
                { x: s.x, y: 0 },
                undefined,
                s.scale,
              ),
          opacity: s.opacity,
        };
        return applyTargetEffect(card, { keyframes: [kf] }, kf).restore;
      });
      runs.set(container, {
        anims: [],
        cards,
        from: frozen,
        to: frozen,
        restores,
        duration: 0,
        ease: (p) => p,
        perspective: o.perspective,
        flat,
      });
    },
  };
}
