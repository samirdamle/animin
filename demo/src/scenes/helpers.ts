// Shared scene helpers (demo spec §4, §6.5).
//
// Two library constraints shape these helpers, and both are flagged in
// the PR body as spec-amendment candidates:
//
// 1. Stagger is a SEQUENCE-level field (library §3.3): a step config
//    carrying `stagger` fails validation (it is not in
//    ANIMATION_FIELDS). The demo spec writes the stagger inside the
//    step config (§3.1, §4.1–4.3), so a scene that staggers N elements
//    expresses it as a nested parallel sequence — one step per element,
//    each targeting `:nth-of-type(n)`, with the stagger on the nested
//    sequence. The timing is exactly the spec's: element i starts at
//    i × gap, and the nested sequence's total is (n−1) × gap + duration.
// 2. The reduced-motion toggle is a runtime override (§6.5): it is
//    spread into each step config at BUILD time, never into the
//    exported timeline JSON — the "View config" block shows the scene's
//    config, and scenes rebuild their timelines on replay so the toggle
//    is re-read.
// 3. `assemble` cannot be a sequence step (library gap, flagged in the
//    PR body for a core follow-up): scheduleSteps() hands every step to
//    makeAnim() → compile(), and compile() rejects compositions
//    ("assemble is a composition, not a single animation"). Only
//    animin() expands assemble (assembleOn). The library spec says
//    assemble is "implemented as a sequence" (§11) and the demo spec
//    uses it as a step (§4.3, §4.5) — so the demo spells the expansion
//    out: a nested parallel stagger of `fade-up` over the children,
//    gap 80, which is exactly what assembleOn does (same effect, same
//    timing). One consequence: totalDuration() counts an assemble step
//    as 600 ms (it cannot see the children), while the expansion counts
//    (n−1) × 80 + 600 — the CM total is 10,200 ms, not 9,640 ms.

import { motionConfig } from "../chrome";
import type {
  AnimationConfig,
  SequenceConfig,
  Step,
  TriggerConfig,
} from "@samirdamle/animin";

/** A timeline object: the JSON the "View config" block shows. */
export interface TimelineJson {
  mode?: "serial" | "parallel";
  trigger?: TriggerConfig;
  steps: Step[];
}

/**
 * A nested parallel sequence that staggers one config over `count`
 * elements matching `base`, starting at `:nth-of-type(start)`.
 * `start` is 1 unless the elements are not the first of their type
 * among their siblings (e.g. the card rows, which follow the title).
 */
export function staggerSteps(
  base: string,
  count: number,
  config: AnimationConfig,
  gap: number,
  start = 1,
): SequenceConfig {
  const steps: Step[] = [];
  for (let i = 0; i < count; i++) {
    steps.push({
      target: `${base}:nth-of-type(${start + i})`,
      config: { ...config },
    });
  }
  return { mode: "parallel", stagger: { gap }, steps };
}

/**
 * A nested parallel sequence that staggers one config over explicit
 * targets — the assemble expansion (see the module header): the same
 * `fade-up` stagger assembleOn applies to a container's children.
 */
export function parallelSteps(
  targets: string[],
  config: AnimationConfig,
  gap: number,
): SequenceConfig {
  return {
    mode: "parallel",
    stagger: { gap },
    steps: targets.map((target) => ({ target, config: { ...config } })),
  };
}

/** Deep-clone JSON data (the timeline objects are plain JSON). */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Spread the current motion override into every step config of a
 * timeline (recursively, through nested sequences). Returns a fresh
 * object — the exported timeline JSON is never mutated.
 */
export function applyMotionToSteps(steps: Step[]): Step[] {
  const override = motionConfig();
  const apply = (list: Step[]): Step[] =>
    list.map((step) => {
      if ("steps" in step.config) {
        const nested = step.config as SequenceConfig;
        return {
          ...step,
          config: { ...nested, steps: apply(cloneJson(nested.steps)) },
        };
      }
      return {
        ...step,
        config: { ...(step.config as AnimationConfig), ...override },
      };
    });
  return apply(cloneJson(steps));
}

/**
 * Build the sequence options for a timeline object of the shape
 * `{ mode, trigger?, steps }`. `withTrigger` is false on replay builds:
 * the initial build wires the trigger; a replay plays directly.
 */
export function sequenceOptions(
  timeline: TimelineJson,
  withTrigger = true,
): {
  mode?: "serial" | "parallel";
  trigger?: TriggerConfig;
} {
  const options: {
    mode?: "serial" | "parallel";
    trigger?: TriggerConfig;
  } = {};
  if (timeline.mode !== undefined) options.mode = timeline.mode;
  if (withTrigger && timeline.trigger !== undefined) {
    options.trigger = timeline.trigger;
  }
  return options;
}
