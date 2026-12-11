// Demo timing module (architecture review 2026-12-11, candidate 1;
// issue #137, demo half). The single source for demo timing rules:
// Rule L (§3.3) totals, scheduled totals, §12 reduced-motion
// degradation, and stagger offsets.
//
// Pure, no DOM, no classes, no state. Exactly four functions form the
// interface; everything else in this file is internal. The library
// half (issue #138) will add `src/timing.ts` with the same rules —
// the demo cannot import library internals (demo imports built dist
// by package name, never `../src/`), so the two modules are pinned
// together by shared test vectors (spec-timing-module.md), not by a
// shared file. `totalDuration()` here mirrors the library's
// `totalDuration()` (validate.ts) exactly, including preset defaults,
// Rule M mode-flip defaults, the assemble one-child floor, and the
// serial/parallel cursor rules — verified by the same vectors in
// test/demo-timing.test.ts.

import { PRESETS } from "@samirdamle/animin/presets";
import type {
  AnimationConfig,
  SequenceConfig,
  Step,
} from "@samirdamle/animin";

const TIME_MAX = 60000;
const TIME_RE = /^(\d+(?:\.\d+)?)(ms|s)$/;

/** A time value (number ms, "600ms", "1.5s") -> ms; null when unparsable. */
function parseTime(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = TIME_RE.exec(v.trim());
    if (m) return m[2] === "s" ? Number(m[1]) * 1000 : Number(m[1]);
  }
  return null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A preset's natural direction: enter -> "in", exit -> "out",
 *  everything else has none (mode is ignored) — except draw-in,
 *  whose family is "svg" but whose natural direction is "in"
 *  (library PRESET_META), so the mode flip still applies to it. */
function naturalOf(
  preset: { name: string; family?: string } | undefined,
): "in" | "out" | null {
  if (preset?.family === "enter") return "in";
  if (preset?.family === "exit") return "out";
  if (preset?.name === "draw-in") return "in";
  return null;
}

/**
 * Default duration in ms for one animation (Rule M + spec §8
 * defaults): the preset's declared default, unless `mode` flips the
 * preset from its natural direction — then the mode default (in 600 /
 * out 400). A config with no preset (custom effects) defaults to the
 * mode default.
 */
function defaultDuration(cfg: Record<string, unknown>): number {
  const preset =
    typeof cfg.preset === "string"
      ? PRESETS.find((p) => p.name === cfg.preset)
      : undefined;
  const natural = naturalOf(preset);
  const mode = cfg.mode;
  if (natural !== null && (mode === "in" || mode === "out") && mode !== natural) {
    return mode === "in" ? 600 : 400;
  }
  if (preset !== undefined) return preset.defaults.duration;
  return mode === "out" ? 400 : 600;
}

/** Duration of one animation in ms: duration x iterations + delay. */
function animationMs(cfg: Record<string, unknown>): number {
  const d = parseTime(cfg.duration);
  const duration =
    d !== null && d >= 0 && d <= TIME_MAX ? d : defaultDuration(cfg);
  const iterations =
    cfg.iterations === "infinite"
      ? Number.POSITIVE_INFINITY
      : typeof cfg.iterations === "number"
        ? cfg.iterations
        : 1;
  const delay = parseTime(cfg.delay) ?? 0;
  return duration * iterations + delay;
}

/**
 * Stagger offset in ms for step `index` at gap `gap` (sequence-level
 * stagger, spec §3.3): step i starts i gaps after the sequence start.
 */
export function staggerOffset(index: number, gap: number): number {
  return index * gap;
}

/**
 * Scheduled total of a step list in ms (spec §3.3 Rule L): the end of
 * the last step under the serial/parallel cursor. Serial: steps run
 * back-to-back, never starting before the previous step finishes
 * (`at` is an absolute start offset, clamped to the cursor). Parallel:
 * steps start at their `at` offset (default 0). Each step's start is
 * shifted by its stagger offset. A step that is itself a sequence
 * counts its own scheduled total.
 */
export function scheduledTotal(
  steps: Step[],
  mode: "serial" | "parallel" = "serial",
  staggerGapMs = 0,
): number {
  const serial = mode !== "parallel";
  let cursor = 0;
  let total = 0;
  steps.forEach((step, i) => {
    if (!isRecord(step) || !isRecord(step.config)) return;
    const stepDur = totalDuration(
      step.config as AnimationConfig | SequenceConfig,
    );
    const offset = staggerOffset(i, staggerGapMs);
    const at =
      "at" in step ? (parseTime(step.at) ?? 0) : null;
    let start: number;
    if (serial) {
      start = (at !== null ? Math.max(cursor, at) : cursor) + offset;
      cursor = Math.max(cursor, start + stepDur);
    } else {
      start = (at ?? 0) + offset;
    }
    total = Math.max(total, start + stepDur);
  });
  return total;
}

/**
 * Total duration of a config in ms (spec §3.3 Rule L). Serial: sum of
 * step durations + stagger offsets; parallel: max(step durations +
 * offsets). A step's duration is duration x iterations + delay; `at`
 * is an absolute start offset. "infinite" iterations give Infinity.
 * A bare assemble step counts its one-child floor (600 ms): the pure
 * computation cannot see the children — the Timeline's scheduled
 * total is the one that counts the expansion. Assumes a valid config.
 */
export function totalDuration(
  config: AnimationConfig | SequenceConfig,
): number {
  if (!isRecord(config)) return 0;
  if ("steps" in config) {
    const seq = config as unknown as Record<string, unknown>;
    const stagger = isRecord(seq.stagger) ? seq.stagger : null;
    const gap =
      stagger !== null ? (parseTime(stagger.gap) ?? 80) : 0;
    return scheduledTotal(
      (seq.steps as Step[]) ?? [],
      seq.mode === "parallel" ? "parallel" : "serial",
      gap,
    );
  }
  return animationMs(config as unknown as Record<string, unknown>);
}

/**
 * A config degraded under reduced motion (spec §12), pure: `mode` is
 * passed in — this module never reads matchMedia. `instant` jumps to
 * the end state (duration 0, direction normal, a `none` fill becomes
 * `forwards`); `auto` / `opacity` cap the duration at 200 ms. Both
 * force iterations to 1. The delay survives in both modes. Sequences
 * degrade step by step, preserving `at`, mode, and stagger.
 */
export function degraded(
  config: AnimationConfig | SequenceConfig,
  mode: "instant" | "auto" | "opacity",
): AnimationConfig | SequenceConfig {
  if (!isRecord(config)) return config;
  if ("steps" in config) {
    const seq = config as unknown as SequenceConfig;
    return {
      ...seq,
      steps: seq.steps.map((step) => ({
        ...step,
        config: degraded(
          step.config as AnimationConfig | SequenceConfig,
          mode,
        ),
      })),
    };
  }
  const cfg = config as unknown as Record<string, unknown>;
  const parsed = parseTime(cfg.duration);
  const bare =
    parsed !== null && parsed >= 0 && parsed <= TIME_MAX
      ? parsed
      : defaultDuration(cfg);
  const duration = mode === "instant" ? 0 : Math.min(bare, 200);
  return {
    ...(cfg as unknown as AnimationConfig),
    duration,
    iterations: 1,
    ...(mode === "instant"
      ? {
          direction: "normal",
          ...(cfg.fill === "none" ? { fill: "forwards" as const } : {}),
        }
      : {}),
  };
}
