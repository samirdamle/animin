// Animin — target-effect module (architecture review 2026-12-11,
// candidate 2; issue #143, WAAPI + CSS half). The single source for
// what happens to a target element: SVG transform-box / origin
// normalisation (§11), tilt centre origin (#108), page-turn hinge
// origin (#110), Rule N explicit-origin precedence (§3.1), runtime
// dash-length measurement (§11), and idempotent inline-style restore.
//
// The interface is `applyTargetEffect(target, compiled)`, returning
// `{ keyframes, restore }`: the keyframes with any `"length"`
// dashoffset resolved to the measured length, and an idempotent
// `restore()` that puts back exactly the inline styles the module
// touched. `hasPerspectiveTransform` and `resolveOrigins` are also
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
export function resolveOrigins(c: CompiledAnimation): {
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
 * - `restore()` puts back the pre-run inline values of exactly
 *   `transform-box`, `transform-origin`, and `stroke-dasharray` —
 *   the only properties this module writes. Calling it twice is
 *   the same as calling it once, and it is safe on a detached
 *   element: it only writes the snapshot back.
 */
export function applyTargetEffect(
  el: Element,
  compiled: CompiledAnimation,
): { keyframes: Keyframe[]; restore: () => void } {
  const style = (el as HTMLElement).style;
  const prevBox = style.getPropertyValue("transform-box");
  const prevOrigin = style.getPropertyValue("transform-origin");
  const prevDash = style.getPropertyValue("stroke-dasharray");
  const restore = (): void => {
    style.setProperty("transform-box", prevBox);
    style.setProperty("transform-origin", prevOrigin);
    style.setProperty("stroke-dasharray", prevDash);
  };

  const svg = el.namespaceURI === SVG_NS;
  const { origin, svgOrigin } = resolveOrigins(compiled);
  if (svg && svgOrigin !== undefined) {
    style.setProperty("transform-box", "fill-box");
    style.setProperty("transform-origin", svgOrigin);
  } else if (origin !== undefined) {
    style.setProperty("transform-origin", origin);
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
