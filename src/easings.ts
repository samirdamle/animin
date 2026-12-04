// Built-in easings (spec §7). A raw `cubic-bezier(...)` or `steps(...)`
// string passes through unchanged; custom easings are registered with
// `registerEasing` (step 9, §9.3). The validator accepts built-in names
// plus the two raw forms only — so this step ships the names alone. The
// name → CSS-value map lands with the compiler in step 4, which is the
// first consumer that needs the values.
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
