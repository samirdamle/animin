// Built-in easings + registry (spec §7, §9.3).
//
// The seven locked names resolve to CSS values; a raw `cubic-bezier(...)`
// or `steps(...)` string passes through unchanged. Custom easings are
// registered with `registerEasing(name, value)` and then behave exactly
// like a built-in one — including in `validate()`, which accepts
// registered names at runtime (the JSON Schema lists only the
// built-ins, spec §7). A registered value is resolved eagerly at
// registration, so an alias to another name never chains at resolve
// time. The compiler (step 3, §4.3) is the first consumer of the
// name → CSS-value map; the registry builds on top of it.
import { AniminError } from "./errors";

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
 * Built-in name → CSS easing value (spec §7). The full locked set —
 * step 3's "minimal" map already held all seven; this step adds the
 * registry around it, not more built-ins.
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

/** Raw easing forms that pass through unchanged (spec §7). */
export const CUBIC_BEZIER_RE =
  /^cubic-bezier\(\s*(-?[\d.]+, *){3}-?[\d.]+\s*\)$/;
export const STEPS_RE =
  /^steps\(\s*\d+\s*(?:,\s*(?:jump-(?:start|end|none|both)|start|end)\s*)?\)$/;

/** CSS easing keywords. */
const EASING_KEYWORDS = ["linear", "ease", "ease-in", "ease-out", "ease-in-out"];

/** True for a raw CSS easing value: a keyword, `cubic-bezier(...)`, or `steps(...)`. */
export function isEasingValue(value: string): boolean {
  return (
    EASING_KEYWORDS.includes(value) ||
    CUBIC_BEZIER_RE.test(value) ||
    STEPS_RE.test(value)
  );
}

const NAME_RE = /^[a-z][a-z0-9-]*$/;

/** Custom easings registered with `registerEasing` (§9.3). Values are stored resolved. */
const registered = new Map<string, string>();

/** True when `name` is a registered custom easing (§7). */
export function isRegisteredEasing(name: string): boolean {
  return registered.has(name);
}

/** True when `name` is a built-in or a registered easing. */
export function isKnownEasing(name: string): boolean {
  return (
    Object.prototype.hasOwnProperty.call(EASING_VALUES, name) ||
    registered.has(name)
  );
}

/**
 * Register a custom easing (spec §9.3). The name must be kebab-case
 * and not already taken — overwriting a built-in silently would make
 * demos unreproducible, so a duplicate throws. The value is a CSS
 * easing (keyword, `cubic-bezier()`, `steps()`) or an easing name
 * (built-in or already-registered — an alias); anything else throws.
 */
export function registerEasing(name: string, value: string): void {
  if (!NAME_RE.test(name)) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "name",
      received: name,
      expected: 'a kebab-case name, e.g. "my-ease"',
      fix: 'Use a lowercase name starting with a letter, e.g. registerEasing("my-ease", "cubic-bezier(0.2, 0, 0, 1)").',
    });
  }
  if (isKnownEasing(name)) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "name",
      received: name,
      expected: "an easing name that is not already registered",
      fix: `Pick a different name — "${name}" is already taken.`,
    });
  }
  if (!isEasingValue(value) && !isKnownEasing(value)) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "value",
      received: value,
      expected:
        "a CSS easing (linear, ease, cubic-bezier(), steps()) or an easing name",
      fix: 'Use a cubic-bezier() value, e.g. registerEasing("my-ease", "cubic-bezier(0.2, 0, 0, 1)").',
    });
  }
  registered.set(name, resolveEasing(value));
}

/**
 * Resolve an easing to its CSS value: a built-in name maps through
 * `EASING_VALUES`, a registered name through the registry, anything
 * else (a raw `cubic-bezier(...)` / `steps(...)` string) passes through
 * unchanged. The `hasOwnProperty` lookup matters: `EASING_VALUES[x]`
 * would inherit `Object.prototype` members (`"toString"` resolved to a
 * function before this step — unreachable via valid configs, wrong all
 * the same).
 */
export function resolveEasing(easing: string): string {
  if (Object.prototype.hasOwnProperty.call(EASING_VALUES, easing)) {
    return EASING_VALUES[easing];
  }
  const custom = registered.get(easing);
  return custom !== undefined ? custom : easing;
}
