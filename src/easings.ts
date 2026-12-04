// Built-in easings (spec §7). The compiler (step 3, §4.3) is the first
// consumer that needs the name → CSS-value map, so it lives here; the
// easing *registry* — `registerEasing`, custom names — is step 4 (§7,
// §9.3) and builds on top of this map. A raw `cubic-bezier(...)` or
// `steps(...)` string passes through unchanged; the validator accepts
// built-in names plus the two raw forms only.
export const BUILTIN_EASING_NAMES = [
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "smooth",
  "overshoot",
] as const;

/** `smooth` is the library's signature default easing (spec §7). */
export const DEFAULT_EASING = "smooth";

/**
 * Built-in name → CSS easing value (spec §7). Minimal on purpose: the
 * seven locked names only. Custom/registered names resolve in step 4.
 */
export const EASING_VALUES: Record<string, string> = {
  linear: "linear",
  ease: "ease",
  "ease-in": "cubic-bezier(0.42, 0, 1, 1)",
  "ease-out": "cubic-bezier(0, 0, 0.58, 1)",
  "ease-in-out": "cubic-bezier(0.42, 0, 0.58, 1)",
  smooth: "cubic-bezier(0.22, 1, 0.36, 1)",
  overshoot: "cubic-bezier(0.34, 1.56, 0.64, 1)",
};

/**
 * Resolve an easing to its CSS value: a built-in name maps through
 * `EASING_VALUES`; anything else (a raw `cubic-bezier(...)` / `steps(...)`
 * string, or a name registered in step 4) passes through unchanged.
 */
export function resolveEasing(easing: string): string {
  return EASING_VALUES[easing] ?? easing;
}
