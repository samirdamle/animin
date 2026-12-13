// Tests for the demo timing module (demo/src/timing.ts, issue #137).
// Shared vectors with the future library module (issue #138, spec
// §3.3 Rule L, §12): the two modules must agree on every vector
// here — the demo cannot import library internals, so these vectors,
// not a shared file, keep them from drifting. Cross-checked against
// the library's totalDuration() at the bottom.
import { describe, expect, it } from "vitest";
import {
  degraded,
  scheduledTotal,
  staggerOffset,
  totalDuration,
} from "../demo/src/timing";
import * as timingModule from "../demo/src/timing";
import { totalDuration as libraryTotalDuration } from "../src/timing";
import { EXPLAINER60_TIMELINE } from "../demo/src/scenes/explainer60";
import type { AnimationConfig, SequenceConfig } from "../src/types";

describe("timing module interface", () => {
  it("exports exactly four pure functions, no classes, no state", () => {
    expect(Object.keys(timingModule).sort()).toEqual([
      "degraded",
      "scheduledTotal",
      "staggerOffset",
      "totalDuration",
    ]);
  });
});

describe("totalDuration: single animations", () => {
  it("uses the preset default for its natural mode", () => {
    expect(totalDuration({ preset: "fade", direction: "top" })).toBe(600);
    expect(totalDuration({ preset: "fade", mode: "out" })).toBe(400);
    expect(totalDuration({ preset: "pulse" })).toBe(500);
    expect(totalDuration({ preset: "heartbeat" })).toBe(700);
    expect(totalDuration({ preset: "spin" })).toBe(2000);
    expect(totalDuration({ preset: "float" })).toBe(3000);
    expect(totalDuration({ preset: "marquee" })).toBe(8000);
    expect(totalDuration({ preset: "ken-burns" })).toBe(12000);
    expect(totalDuration({ preset: "draw-in" })).toBe(1200);
  });

  it("uses the mode's default when the mode flips the preset (Rule M)", () => {
    expect(totalDuration({ preset: "fade", direction: "top", mode: "out" })).toBe(400);
    expect(totalDuration({ preset: "fade" })).toBe(600);
    expect(totalDuration({ preset: "draw-in", mode: "out" })).toBe(400);
  });

  it("ignores mode for presets without a natural direction", () => {
    expect(totalDuration({ preset: "pulse", mode: "out" })).toBe(500);
    expect(totalDuration({ preset: "spin", mode: "in" })).toBe(2000);
  });

  it("defaults a custom-effects config to the mode default", () => {
    expect(
      totalDuration({ effects: [{ name: "opacity", from: 0, to: 1 }] }),
    ).toBe(600);
    expect(
      totalDuration({ effects: [{ name: "opacity" }], mode: "out" }),
    ).toBe(400);
  });

  it("counts a bare assemble step as its one-child floor (600 ms)", () => {
    expect(totalDuration({ preset: "assemble" })).toBe(600);
    expect(
      totalDuration({ steps: [{ config: { preset: "assemble" } }] }),
    ).toBe(600);
    expect(
      totalDuration({
        steps: [
          { config: { preset: "assemble" } },
          { config: { preset: "fade", direction: "top" } },
        ],
      }),
    ).toBe(1200);
  });

  it("applies explicit duration, delay, and iterations", () => {
    expect(
      totalDuration({ preset: "fade", direction: "top", duration: 800, delay: 100 }),
    ).toBe(900);
    expect(totalDuration({ preset: "fade", direction: "top", iterations: 2 })).toBe(1200);
    expect(
      totalDuration({
        preset: "fade", direction: "top",
        duration: 200,
        delay: 50,
        iterations: 3,
      }),
    ).toBe(650);
    expect(totalDuration({ preset: "spin", iterations: "infinite" })).toBe(
      Infinity,
    );
  });

  it("parses ms/s duration strings, and falls back on unparseable ones", () => {
    expect(totalDuration({ preset: "fade", direction: "top", duration: "800ms" })).toBe(800);
    expect(totalDuration({ preset: "fade", direction: "top", duration: "1.5s" })).toBe(1500);
    // A bare numeric string is not a time (library parseTime): the
    // preset default applies, not the string.
    expect(totalDuration({ preset: "fade", direction: "top", duration: "8000" })).toBe(600);
    // Out-of-range durations fall back to the default.
    expect(totalDuration({ preset: "fade", direction: "top", duration: 70000 })).toBe(600);
    expect(totalDuration({ preset: "fade", direction: "top", duration: -100 })).toBe(600);
  });
});

describe("totalDuration: serial sequences (Rule L)", () => {
  it("sums step durations", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "out" } },
        ],
      }),
    ).toBe(1000);
  });

  it("adds the stagger offset to each step after the first", () => {
    expect(
      totalDuration({
        stagger: { gap: 80 },
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "out" } },
        ],
      }),
    ).toBe(1080);
  });

  it("clamps `at` to the serial cursor — a step never starts early", () => {
    // Second step asks for at: 100 but the first runs 600 ms.
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: 100 },
        ],
      }),
    ).toBe(1200);
  });

  it("honours `at` past the cursor — a gap stays a gap", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: 5000 },
        ],
      }),
    ).toBe(5600);
  });

  it("treats a negative numeric `at` as no earlier than the cursor", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: -100 },
        ],
      }),
    ).toBe(1200);
  });

  it("counts a nested sequence step by its own total", () => {
    expect(
      totalDuration({
        steps: [
          {
            config: {
              mode: "parallel",
              steps: [
                { config: { preset: "fade", direction: "top" } },
                { config: { preset: "fade", direction: "top" } },
              ],
            },
          },
          { config: { preset: "fade", direction: "top" } },
        ],
      }),
    ).toBe(1200);
  });

  it("returns 0 for an empty sequence", () => {
    expect(totalDuration({ steps: [] })).toBe(0);
    expect(totalDuration({ mode: "parallel", steps: [] })).toBe(0);
  });
});

describe("totalDuration: parallel sequences (Rule L)", () => {
  it("takes the max step end, not the sum", () => {
    expect(
      totalDuration({
        mode: "parallel",
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "float" } },
        ],
      }),
    ).toBe(3000);
  });

  it("adds stagger offsets and `at` in parallel", () => {
    expect(
      totalDuration({
        mode: "parallel",
        stagger: { gap: 80 },
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: 500 },
        ],
      }),
    ).toBe(1180);
  });
});

describe("scheduledTotal", () => {
  const steps = [
    { config: { preset: "fade", direction: "top" } },
    { config: { preset: "fade", mode: "out" } },
  ];

  it("is the serial cursor: sum plus stagger", () => {
    expect(scheduledTotal(steps)).toBe(1000);
    expect(scheduledTotal(steps, "serial", 80)).toBe(1080);
  });

  it("is the parallel max: longest step end", () => {
    expect(scheduledTotal(steps, "parallel")).toBe(600);
    // Stagger shifts step 2 to start at 80 ms and end at 480 ms —
    // still under step 1's 600 ms end, so the max stays 600.
    expect(scheduledTotal(steps, "parallel", 80)).toBe(600);
  });

  it("honours `at` in both modes", () => {
    const withAt = [
      { config: { preset: "fade", direction: "top" } },
      { config: { preset: "fade", direction: "top" }, at: 5000 },
    ];
    expect(scheduledTotal(withAt)).toBe(5600);
    expect(scheduledTotal(withAt, "parallel")).toBe(5600);
  });

  it("counts a nested sequence step by its own scheduled total", () => {
    expect(
      scheduledTotal([
        {
          config: {
            mode: "parallel",
            stagger: { gap: 80 },
            steps: [
              { config: { preset: "fade", direction: "top" } },
              { config: { preset: "fade", direction: "top" } },
            ],
          },
        },
      ]),
    ).toBe(680);
  });

  it("returns 0 for no steps", () => {
    expect(scheduledTotal([])).toBe(0);
  });

  it("agrees with totalDuration on the same sequence", () => {
    const seq: SequenceConfig = {
      mode: "parallel",
      stagger: { gap: 80 },
      steps: [
        { config: { preset: "fade", direction: "top" }, at: 100 },
        { config: { preset: "float" } },
      ],
    };
    expect(scheduledTotal(seq.steps, seq.mode, 80)).toBe(
      totalDuration(seq),
    );
  });
});

describe("staggerOffset", () => {
  it("is index x gap, starting at 0", () => {
    expect(staggerOffset(0, 80)).toBe(0);
    expect(staggerOffset(1, 80)).toBe(80);
    expect(staggerOffset(3, 80)).toBe(240);
    expect(staggerOffset(2, 0)).toBe(0);
  });
});

describe("degraded", () => {
  it("instant: duration 0, delay survives, iterations forced to 1", () => {
    const out = degraded(
      { preset: "fade", direction: "top", duration: 600, delay: 100, iterations: 4 },
      "instant",
    ) as AnimationConfig;
    expect(out.duration).toBe(0);
    expect(out.delay).toBe(100);
    expect(out.iterations).toBe(1);
  });

  it("instant: direction forced normal, none fill becomes forwards", () => {
    const out = degraded(
      {
        preset: "fade", direction: "top",
        direction: "reverse",
        fill: "none",
      } as AnimationConfig,
      "instant",
    ) as AnimationConfig;
    expect(out.direction).toBe("normal");
    expect(out.fill).toBe("forwards");
    // A non-none fill is left alone.
    const kept = degraded(
      { preset: "fade", direction: "top", fill: "backwards" } as AnimationConfig,
      "instant",
    ) as AnimationConfig;
    expect(kept.fill).toBe("backwards");
  });

  it("auto/opacity: duration capped at 200 ms, iterations forced to 1", () => {
    for (const mode of ["auto", "opacity"] as const) {
      const out = degraded(
        { preset: "float", duration: 3000, iterations: 4 },
        mode,
      ) as AnimationConfig;
      expect(out.duration).toBe(200);
      expect(out.iterations).toBe(1);
    }
    // Under the cap the duration is untouched.
    const small = degraded(
      { preset: "fade", direction: "top", duration: 100 },
      "auto",
    ) as AnimationConfig;
    expect(small.duration).toBe(100);
  });

  it("resolves a missing duration from the preset default before capping", () => {
    const out = degraded({ preset: "float" }, "auto") as AnimationConfig;
    expect(out.duration).toBe(200);
    // …and never throws on infinite iterations: degradation bounds them.
    const loop = degraded(
      { preset: "spin", iterations: "infinite" },
      "auto",
    ) as AnimationConfig;
    expect(loop.duration).toBe(200);
    expect(loop.iterations).toBe(1);
  });

  it("degrades a sequence step by step, preserving at, mode, stagger", () => {
    const seq: SequenceConfig = {
      mode: "serial",
      stagger: { gap: 80 },
      steps: [
        { config: { preset: "fade", direction: "top", duration: 600 }, at: 0 },
        { config: { preset: "float", duration: 3000, iterations: 4 } },
      ],
    };
    const out = degraded(seq, "auto") as SequenceConfig;
    expect(out.mode).toBe("serial");
    expect(out.stagger).toEqual({ gap: 80 });
    expect(out.steps[0]?.at).toBe(0);
    expect(
      (out.steps[0]?.config as AnimationConfig).duration,
    ).toBe(200);
    expect(
      (out.steps[1]?.config as AnimationConfig).duration,
    ).toBe(200);
    expect(
      (out.steps[1]?.config as AnimationConfig).iterations,
    ).toBe(1);
  });

  it("degrades nested sequences recursively", () => {
    const seq: SequenceConfig = {
      steps: [
        {
          config: {
            mode: "parallel",
            steps: [{ config: { preset: "fade", direction: "top", duration: 600 } }],
          },
        },
      ],
    };
    const out = degraded(seq, "instant") as SequenceConfig;
    const inner = out.steps[0]?.config as SequenceConfig;
    expect(
      (inner.steps[0]?.config as AnimationConfig).duration,
    ).toBe(0);
  });
});

describe("degraded totals mirror the compiler's §12 rules", () => {
  it("instant / auto / undegraded totals of the 60 s explainer", () => {
    // instant: every duration 0, delays survive — the closing badge
    // delay (5,500 ms) is the only duration left, and it starts at
    // 52,000 (the chapter-5 `at`, since every earlier step is 0 ms),
    // so the total is 57,500 ms.
    expect(
      totalDuration(degraded(EXPLAINER60_TIMELINE, "instant")),
    ).toBe(57500);
    // auto: every duration capped at 200 ms, iterations forced to 1.
    // The float step (3,000 ms x 4) degrades to a single 200 ms pass.
    // Chapter 5 is four 200 ms steps + the badge (200 ms + 5,500 ms
    // delay) from 52,000, so the total is 58,500 ms.
    expect(totalDuration(degraded(EXPLAINER60_TIMELINE, "auto"))).toBe(
      58500,
    );
    expect(totalDuration(EXPLAINER60_TIMELINE)).toBe(60000);
  });

  it("a degraded infinite loop is finite", () => {
    expect(
      totalDuration(
        degraded({ preset: "spin", iterations: "infinite" }, "auto"),
      ),
    ).toBe(200);
  });
});

describe("demo totalDuration agrees with the library", () => {
  const configs: (AnimationConfig | SequenceConfig)[] = [
    { preset: "fade", direction: "top" },
    { preset: "fade" },
    { preset: "pulse", mode: "out" },
    { preset: "assemble" },
    { preset: "float", iterations: 4 },
    { preset: "fade", direction: "top", duration: "1.5s", delay: "100ms" },
    {
      steps: [
        { config: { preset: "fade", direction: "top" } },
        { config: { preset: "fade", mode: "out" }, at: 5000 },
      ],
    },
    {
      mode: "parallel",
      stagger: { gap: 80 },
      steps: [
        { config: { preset: "fade", direction: "top" } },
        { config: { preset: "float" } },
      ],
    },
    {
      stagger: { gap: 80 },
      steps: [
        { config: { preset: "assemble" } },
        { config: { preset: "fade", direction: "top" } },
      ],
    },
  ];
  for (const config of configs) {
    it(`matches the library for ${JSON.stringify(config)}`, () => {
      expect(totalDuration(config)).toBe(libraryTotalDuration(config));
    });
  }
});
