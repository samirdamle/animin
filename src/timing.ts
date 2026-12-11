// Animin — timing module (architecture review 2026-12-11, candidate 1;
// issue #138, library half). The single source for library timing
// rules: Rule L (§3.3) totals, scheduled totals, §12 reduced-motion
// degradation, and stagger offsets.
//
// Pure, no DOM, no classes, no state. The interface is four functions:
// `totalDuration`, `scheduledTotal`, `degraded`, `staggerOffset`.
// `parseTime` and `defaultDuration` are also exported: they are the
// shared primitives the interface — and the internal consumers
// (validate, compile, playback, scan) — are built on, not a second
// timing surface. The demo module (`demo/src/timing.ts`, #137) exports
// only the four: its consumers never need the parsers separately.
// The two modules are pinned together by shared test vectors
// (spec-timing-module.md), not by a shared file — the demo cannot
// import library internals.
//
// `totalDuration()` keeps its exact public shape and purity
// (config-only, never reads `matchMedia`).

import { PRESET_META } from "./preset-meta";
import type {
  AnimationConfig,
  SequenceConfig,
  Step,
} from "./types";

type Rec = Record<string, unknown>;

const TIME_MAX = 60000;
const TIME_RE = /^(\d+(?:\.\d+)?)(ms|s)$/;

const isRecord = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/**
 * Parse a time value to ms; null when unparsable (Rule B). A number is
 * ms as-is; a string needs an `ms`/`s` unit — a bare numeric string is
 * not a time.
 */
export function parseTime(v: unknown): number | null {
  if (isNum(v)) return v;
  if (isStr(v)) {
    const m = TIME_RE.exec(v.trim());
    if (m) return m[2] === "s" ? Number(m[1]) * 1000 : Number(m[1]);
  }
  return null;
}

/**
 * Default duration in ms for one animation (Rule M + spec §8 defaults).
 * A preset registered at runtime has no table row: its definition's
 * declared duration is the default (via `fallback`) — the generic
 * 600/400 mode default only applies when nothing is declared.
 * Built-ins always have a row, so Rule M is untouched for them.
 */
export function defaultDuration(cfg: Rec, fallback?: number): number {
  const presetName = isStr(cfg.preset) ? cfg.preset : null;
  const meta = presetName !== null ? PRESET_META[presetName] : undefined;
  if (meta === undefined) return fallback ?? (cfg.mode === "out" ? 400 : 600);
  if (meta[0] === null) return meta[1];
  const effective = cfg.mode === "out" || cfg.mode === "in" ? cfg.mode : meta[0];
  if (effective === meta[0]) return meta[1];
  return effective === "in" ? 600 : 400;
}

/** Duration of one animation in ms: duration × iterations + delay. */
function animationMs(cfg: Rec): number {
  const d = parseTime(cfg.duration);
  const duration = d !== null && d >= 0 && d <= TIME_MAX ? d : defaultDuration(cfg);
  const iterations =
    cfg.iterations === "infinite"
      ? Number.POSITIVE_INFINITY
      : isNum(cfg.iterations)
        ? cfg.iterations
        : 1;
  const delay = parseTime(cfg.delay) ?? 0;
  return duration * iterations + delay;
}

/**
 * Stagger offset in ms for step/element `index` at gap `gap`
 * (spec §3.3 Rule K, §5.2). Two arguments are the sequence-level
 * rule: step `i` starts `i × gap` after its mode-determined start.
 * With `from`/`total` it is the within-step element rule: `first` is
 * document order; `last` reverses it; `center` starts from the middle
 * element(s) outward; `edges` starts from the outermost inward — the
 * same rank in gap units playback and the scanner used to compute
 * separately, now one function.
 */
export function staggerOffset(
  index: number,
  gap: number,
  from = "first",
  total = index + 1,
): number {
  if (from === "last") return (total - 1 - index) * gap;
  if (from === "center")
    return Math.floor(Math.abs(index - (total - 1) / 2)) * gap;
  if (from === "edges") return Math.min(index, total - 1 - index) * gap;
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
    const at = "at" in step ? (parseTime(step.at) ?? 0) : null;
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
 * Total duration of a config in ms (spec §3.3 Rule L). Serial: Σ step
 * durations + Σ stagger offsets; parallel: max(step durations +
 * offsets). A step's duration is duration × iterations + delay; `at`
 * is an absolute start offset (serial steps never start before the
 * previous step finishes). "infinite" iterations give Infinity. A bare
 * assemble step counts its one-child floor (600 ms): the pure
 * computation cannot see the children — the Timeline's scheduled
 * total is the one that counts the expansion. Assumes a valid config.
 */
export function totalDuration(
  config: AnimationConfig | SequenceConfig,
): number {
  if (!isRecord(config)) return 0;
  if ("steps" in config) {
    const seq = config as unknown as Rec;
    const stagger = isRecord(seq.stagger) ? seq.stagger : null;
    const gap = stagger !== null ? (parseTime(stagger.gap) ?? 80) : 0;
    return scheduledTotal(
      (seq.steps as Step[]) ?? [],
      seq.mode === "parallel" ? "parallel" : "serial",
      gap,
    );
  }
  return animationMs(config as unknown as Rec);
}

/**
 * A config degraded under reduced motion (spec §12), pure: `mode` is
 * passed in — this module never reads `matchMedia`. `instant` jumps to
 * the end state (duration 0, direction normal, a `none` fill becomes
 * `forwards`); `auto` / `opacity` cap the duration at 200 ms. Both
 * force iterations to 1. The delay survives in both modes. Sequences
 * degrade step by step, preserving `at`, mode, and stagger. The
 * compiler applies this (§12): it degrades the config, then applies
 * the keyframe-level half (instant: [identity, end] stops;
 * auto/opacity: opacity primitives only) itself.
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
  const cfg = config as unknown as Rec;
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
