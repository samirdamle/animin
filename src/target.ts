// Animin — target-effect module (architecture review 2026-12-11,
// candidate 2; #143 WAAPI + CSS half, #144 coverflow freeze). The
// single source for what happens to a target element: SVG
// transform-box / origin normalisation (§11), tilt centre origin
// (#108), page-turn hinge origin (#110), Rule N explicit-origin
// precedence (§3.1), runtime dash-length measurement (§11), the
// coverflow freeze's inline transform/opacity (§9.6), and
// idempotent inline-style restore.
//
// The interface is `applyTargetEffect(target, compiled, frozen?)`,
// returning `{ keyframes, restore }`: the keyframes with any
// `"length"` dashoffset resolved to the measured length, and an
// idempotent `restore()` that puts back exactly the inline styles
// the module touched. `hasPerspectiveTransform` and
// `resolveOrigins` are also
// exported: they are the shared primitives the interface — and the
// internal consumers — are built on, not a second target surface.
// `classRule` (scan, step 10) has no element, so it cannot call
// `applyTargetEffect` — it needs the pure origin resolutions
// separately to emit the generated rule; `wire()` needs the tilt
// test separately to route SVG tilt to WAAPI. (Same precedent as
// the timing module's `parseTime` / `defaultDuration`, #138.)
//
// Pure except for the inline styles it writes and the one
// `getTotalLength()` measurement: no classes, no state, no DOM
// reads beyond the target itself. No new exported API.

import type { CompiledAnimation } from "./compile";
import { AniminError } from "./errors";
import { PRIMITIVES } from "./primitives";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * True when any keyframe's transform carries a `perspective(`
 * fragment — i.e. the compiled animation uses the tilt primitive
 * (#108). The single `perspective(` test in the codebase: decided
 * once per compiled animation, never per keyframe.
 */
export function hasPerspectiveTransform(
  keyframes: readonly Keyframe[],
): boolean {
  return keyframes.some(
    (kf) =>
      typeof kf.transform === "string" &&
      kf.transform.includes("perspective("),
  );
}

/**
 * The decided origins for a compiled animation, before any target
 * is known. Origin precedence (§11, Rule N): an explicit origin
 * wins; else a preset-declared origin (page-turn's hinge, #110);
 * else the tilt centre (#108); else the SVG fill-box centre (§11).
 * `compiled.origin` already merges Rule N over the preset hinge
 * (compile, §4.3), so the remaining decision is the centre
 * fallback: `origin` is the main-rule origin (centre only for
 * tilt), `svgOrigin` the SVG-scoped origin (centre whenever the
 * animation transforms, tilt or not).
 */
export function resolveOrigins(
  c: Pick<CompiledAnimation, "keyframes" | "origin">,
): {
  origin?: string;
  svgOrigin?: string;
} {
  const hasTransform = c.keyframes.some((kf) => "transform" in kf);
  return {
    origin: c.origin ?? (hasPerspectiveTransform(c.keyframes) ? "center" : undefined),
    svgOrigin: hasTransform ? (c.origin ?? "center") : undefined,
  };
}

/**
 * Apply the target effect for one run on one element and return the
 * resolved keyframes plus an idempotent `restore()`.
 *
 * - SVG + transform: `transform-box: fill-box` and the SVG origin
 *   (explicit origin, else centre). HTML + tilt or explicit origin:
 *   the main origin (explicit, else centre). Anything else: the
 *   target's own defaults are already sane, so nothing is set.
 * - `stroke-dashoffset: "length"` is measured once per run via
 *   `getTotalLength()`; `stroke-dasharray` is set to the same
 *   length and every `"length"` keyframe value is replaced with
 *   it. A non-geometry target is the §11 error, not a silent zero.
 * - With `frozen` (the coverflow freeze, §9.6, #144): the frozen
 *   keyframe's `transform` / `opacity` are written inline so the
 *   element holds its sampled position after its animation is
 *   cancelled, under the same origin decision as a run. The
 *   caller keeps `restore()` and calls it when the freeze ends
 *   (coverflow: on the next call), putting the author's inline
 *   transform/opacity back.
 * - `restore()` puts back the pre-run inline values of exactly
 *   the properties this module wrote: `transform-box`,
 *   `transform-origin`, `stroke-dasharray`, the author's
 *   `mask-image` when the run animates a mask (#146), and — only
 *   when `frozen` was given — `transform` and `opacity`. Without
 *   `frozen` it never touches transform/opacity, so a host's own
 *   mid-run inline changes are not clobbered. Calling it twice
 *   is the same as calling it once, and it is safe on a detached
 *   element: it only writes the snapshot back.
 */
export function applyTargetEffect(
  el: Element,
  compiled: Pick<CompiledAnimation, "keyframes" | "origin">,
  frozen?: Keyframe,
): { keyframes: Keyframe[]; restore: () => void } {
  const style = (el as HTMLElement).style;
  // Exactly the properties this call may write — transform/opacity
  // only for a freeze, so a plain run's restore cannot clobber a
  // host's own mid-run inline changes to them.
  const hasMask = compiled.keyframes.some((kf) => kf.maskImage !== undefined);
  const props = [
    "transform-box",
    "transform-origin",
    "stroke-dasharray",
    // Author mask (#146): snapshotted only when the run animates a
    // mask, restored exactly on cancel/remove — the animation
    // overrides it while running, never permanently.
    ...(hasMask
      ? ["mask-image", "-webkit-mask-image", "mask-size", "mask-position", "mask-repeat"]
      : []),
    ...(frozen === undefined ? [] : ["transform", "opacity"]),
  ];
  const prev = props.map((p) => style.getPropertyValue(p));
  const restore = (): void => {
    props.forEach((p, i) => style.setProperty(p, prev[i]));
  };

  const svg = el.namespaceURI === SVG_NS;
  const { origin, svgOrigin } = resolveOrigins(compiled);
  if (svg && svgOrigin !== undefined) {
    style.setProperty("transform-box", "fill-box");
    style.setProperty("transform-origin", svgOrigin);
  } else if (origin !== undefined) {
    style.setProperty("transform-origin", origin);
  }

  if (frozen !== undefined) {
    for (const k of ["transform", "opacity"] as const) {
      if (frozen[k] !== undefined) {
        style.setProperty(k, String(frozen[k]));
      }
    }
  }

  let keyframes = compiled.keyframes;
  const dashKey = PRIMITIVES["stroke-dashoffset"].waapi;
  if (
    keyframes.some(
      (kf) =>
        (kf as unknown as Record<string, unknown>)[dashKey] === "length",
    )
  ) {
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

  return { keyframes, restore };
}
