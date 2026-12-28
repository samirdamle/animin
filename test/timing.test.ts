// Tests for the library timing module (src/timing.ts, issue #138).
// Shared vectors with the demo module (demo/src/timing.ts, #137;
// spec §3.3 Rule L, §12): the two modules must agree on every vector
// here — the demo cannot import library internals, so these vectors,
// not a shared file, keep them from drifting. Cross-checked against
// the demo's totalDuration() at the bottom, and against the compiler:
// compile() with reduced motion forced must produce exactly the
// timing degraded() computes.
import { beforeEach, describe, expect, it } from "vitest";
import {
  degraded,
  scheduledTotal,
  staggerOffset,
  totalDuration,
} from "../src/timing";
import * as timingModule from "../src/timing";
import {
  degraded as demoDegraded,
  scheduledTotal as demoScheduledTotal,
  staggerOffset as demoStaggerOffset,
  totalDuration as demoTotalDuration,
} from "../demo/src/timing";
import { clearCompileCache, compile } from "../src/compile";
import { resolvePreset } from "../src/registry";
import { EXPLAINER60_TIMELINE } from "../demo/src/scenes/explainer60";
import type { AnimationConfig, SequenceConfig, Step } from "../src/types";

// Side-effect import: presets must be registered in this worker before
// any preset name resolves (step 9 — core alone resolves no names).
import "../src/presets/index";

describe("timing module interface", () => {
  it("exports the four timing functions plus the shared primitives", () => {
    // The interface is the four pure functions (grill Q8); parseTime
    // and defaultDuration are the shared primitives the interface —
    // and validate/compile/playback/scan — are built on.
    expect(Object.keys(timingModule).sort()).toEqual([
      "defaultDuration",
      "degraded",
      "parseTime",
      "scheduledTotal",
      "staggerOffset",
      "totalDuration",
    ]);
  });
});

describe("totalDuration: shared vectors (Rule L, Rule M)", () => {
  it("uses the preset default for its natural mode", () => {
    expect(totalDuration({ preset: "fade", direction: "top" })).toBe(600);
    expect(totalDuration({ preset: "fade", mode: "exit" })).toBe(400);
    expect(totalDuration({ preset: "pulse" })).toBe(500);
    expect(totalDuration({ preset: "heartbeat" })).toBe(700);
    expect(totalDuration({ preset: "spin" })).toBe(2000);
    expect(totalDuration({ preset: "float" })).toBe(3000);
    expect(totalDuration({ preset: "marquee" })).toBe(8000);
    expect(totalDuration({ preset: "ken-burns" })).toBe(12000);
    expect(totalDuration({ preset: "draw-in" })).toBe(1200);
  });

  it("uses the mode's default when the mode flips the preset (Rule M)", () => {
    expect(totalDuration({ preset: "fade", direction: "top", mode: "exit" })).toBe(400);
    expect(totalDuration({ preset: "fade" })).toBe(600);
    expect(totalDuration({ preset: "draw-in", mode: "exit" })).toBe(400);
  });

  it("ignores mode for presets without a natural direction", () => {
    expect(totalDuration({ preset: "pulse", mode: "exit" })).toBe(500);
    expect(totalDuration({ preset: "spin", mode: "enter" })).toBe(2000);
  });

  it("defaults a custom-effects config to the mode default", () => {
    expect(
      totalDuration({ effects: [{ name: "opacity", from: 0, to: 1 }] }),
    ).toBe(600);
    expect(
      totalDuration({ effects: [{ name: "opacity" }], mode: "exit" }),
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
    expect(totalDuration({ preset: "fade", direction: "top", repeat: 2 })).toBe(1200);
    expect(
      totalDuration({
        preset: "fade", direction: "top",
        duration: 200,
        delay: 50,
        repeat: 3,
      }),
    ).toBe(650);
    expect(totalDuration({ preset: "spin", repeat: "forever" })).toBe(
      Infinity,
    );
  });

  it("parses ms/s duration strings, and falls back on unparseable ones", () => {
    expect(totalDuration({ preset: "fade", direction: "top", duration: "800ms" })).toBe(800);
    expect(totalDuration({ preset: "fade", direction: "top", duration: "1.5s" })).toBe(1500);
    expect(totalDuration({ preset: "fade", direction: "top", duration: "8000" })).toBe(600);
    expect(totalDuration({ preset: "fade", direction: "top", duration: 70000 })).toBe(600);
    expect(totalDuration({ preset: "fade", direction: "top", duration: -100 })).toBe(600);
  });

  it("sums serial steps, clamps `at` to the cursor, honours gaps", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "exit" } },
        ],
      }),
    ).toBe(1000);
    expect(
      totalDuration({
        stagger: { gap: 80 },
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "exit" } },
        ],
      }),
    ).toBe(1080);
    // Second step asks for at: 100 but the first runs 600 ms.
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: 100 },
        ],
      }),
    ).toBe(1200);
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

  it("treats an unparseable `at` string as 0", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", direction: "top" }, at: "-100ms" },
        ],
      }),
    ).toBe(1200);
  });

  it("takes the parallel max, not the sum", () => {
    expect(
      totalDuration({
        mode: "parallel",
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "float" } },
        ],
      }),
    ).toBe(3000);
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

  it("returns 0 for an empty sequence, and for a non-record", () => {
    expect(totalDuration({ steps: [] })).toBe(0);
    expect(totalDuration({ mode: "parallel", steps: [] })).toBe(0);
    expect(totalDuration(null as unknown as AnimationConfig)).toBe(0);
  });
});

describe("scheduledTotal", () => {
  const steps: Step[] = [
    { config: { preset: "fade", direction: "top" } },
    { config: { preset: "fade", mode: "exit" } },
  ];

  it("is the serial cursor: sum plus stagger", () => {
    expect(scheduledTotal(steps)).toBe(1000);
    expect(scheduledTotal(steps, "serial", 80)).toBe(1080);
  });

  it("is the parallel max: longest step end", () => {
    expect(scheduledTotal(steps, "parallel")).toBe(600);
    expect(scheduledTotal(steps, "parallel", 80)).toBe(600);
  });

  it("honours `at` in both modes", () => {
    const withAt: Step[] = [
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
    expect(scheduledTotal(seq.steps, seq.mode, 80)).toBe(totalDuration(seq));
  });
});

describe("staggerOffset", () => {
  it("is index x gap for the sequence-level rule", () => {
    expect(staggerOffset(0, 80)).toBe(0);
    expect(staggerOffset(1, 80)).toBe(80);
    expect(staggerOffset(3, 80)).toBe(240);
    expect(staggerOffset(2, 0)).toBe(0);
  });

  it("is the element rank in gap units for `from: last`", () => {
    // 4 elements, last first: ranks 3, 2, 1, 0.
    expect(staggerOffset(0, 80, "last", 4)).toBe(240);
    expect(staggerOffset(1, 80, "last", 4)).toBe(160);
    expect(staggerOffset(3, 80, "last", 4)).toBe(0);
  });

  it("is the element rank in gap units for `from: center`", () => {
    // 5 elements: ranks 2, 1, 0, 1, 2. 4 elements: ranks 1, 0, 0, 1.
    expect(staggerOffset(0, 80, "center", 5)).toBe(160);
    expect(staggerOffset(2, 80, "center", 5)).toBe(0);
    expect(staggerOffset(4, 80, "center", 5)).toBe(160);
    expect(staggerOffset(1, 80, "center", 4)).toBe(0);
    expect(staggerOffset(3, 80, "center", 4)).toBe(80);
  });

  it("is the element rank in gap units for `from: edges`", () => {
    // 5 elements: ranks 0, 1, 2, 1, 0.
    expect(staggerOffset(0, 80, "edges", 5)).toBe(0);
    expect(staggerOffset(2, 80, "edges", 5)).toBe(160);
    expect(staggerOffset(4, 80, "edges", 5)).toBe(0);
  });

  it("defaults `from` to first when only index and gap are given", () => {
    expect(staggerOffset(2, 80, "first", 5)).toBe(160);
  });
});

describe("degraded", () => {
  it("instant: duration 0, delay survives, iterations forced to 1", () => {
    const out = degraded(
      { preset: "fade", direction: "top", duration: 600, delay: 100, repeat: 4 },
      "instant",
    ) as AnimationConfig;
    expect(out.duration).toBe(0);
    expect(out.delay).toBe(100);
    expect(out.repeat).toBe(1);
  });

  it("instant: swing forced off, spatial direction kept, none fill becomes forwards", () => {
    const out = degraded(
      { preset: "fade", direction: "top", swing: true, fill: "none" } as AnimationConfig,
      "instant",
    ) as AnimationConfig;
    expect(out.direction).toBe("top");
    expect(out.swing).toBe(false);
    expect(out.fill).toBe("forwards");
    const kept = degraded(
      { preset: "fade", direction: "top", fill: "backwards" } as AnimationConfig,
      "instant",
    ) as AnimationConfig;
    expect(kept.fill).toBe("backwards");
  });

  it("auto/opacity: duration capped at 200 ms, iterations forced to 1", () => {
    for (const mode of ["auto", "opacity"] as const) {
      const out = degraded(
        { preset: "float", duration: 3000, repeat: 4 },
        mode,
      ) as AnimationConfig;
      expect(out.duration).toBe(200);
      expect(out.repeat).toBe(1);
    }
    const small = degraded(
      { preset: "fade", direction: "top", duration: 100 },
      "auto",
    ) as AnimationConfig;
    expect(small.duration).toBe(100);
  });

  it("resolves a missing duration from the preset default before capping", () => {
    const out = degraded({ preset: "float" }, "auto") as AnimationConfig;
    expect(out.duration).toBe(200);
    const loop = degraded(
      { preset: "spin", repeat: "forever" },
      "auto",
    ) as AnimationConfig;
    expect(loop.duration).toBe(200);
    expect(loop.repeat).toBe(1);
  });

  it("degrades a sequence step by step, preserving at, mode, stagger", () => {
    const seq: SequenceConfig = {
      mode: "serial",
      stagger: { gap: 80 },
      steps: [
        { config: { preset: "fade", direction: "top", duration: 600 }, at: 0 },
        { config: { preset: "float", duration: 3000, repeat: 4 } },
      ],
    };
    const out = degraded(seq, "auto") as SequenceConfig;
    expect(out.mode).toBe("serial");
    expect(out.stagger).toEqual({ gap: 80 });
    expect(out.steps[0]?.at).toBe(0);
    expect((out.steps[0]?.config as AnimationConfig).duration).toBe(200);
    expect((out.steps[1]?.config as AnimationConfig).duration).toBe(200);
    expect((out.steps[1]?.config as AnimationConfig).repeat).toBe(1);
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
    expect((inner.steps[0]?.config as AnimationConfig).duration).toBe(0);
  });

  it("does not mutate its input", () => {
    const cfg = { preset: "fade", direction: "top", duration: 600, repeat: 4 };
    degraded(cfg, "auto");
    expect(cfg.duration).toBe(600);
    expect(cfg.repeat).toBe(4);
    const seq: SequenceConfig = {
      steps: [{ config: { preset: "fade", direction: "top", duration: 600 } }],
    };
    degraded(seq, "instant");
    expect((seq.steps[0]?.config as AnimationConfig).duration).toBe(600);
  });

  it("instant / auto / undegraded totals of the 60 s explainer", () => {
    expect(totalDuration(degraded(EXPLAINER60_TIMELINE, "instant"))).toBe(
      57500,
    );
    expect(totalDuration(degraded(EXPLAINER60_TIMELINE, "auto"))).toBe(58500);
    expect(totalDuration(EXPLAINER60_TIMELINE)).toBe(60000);
  });

  it("a degraded infinite loop is finite", () => {
    expect(
      totalDuration(degraded({ preset: "spin", repeat: "forever" }, "auto")),
    ).toBe(200);
  });
});

describe("compile() agrees with degraded()", () => {
  beforeEach(() => {
    clearCompileCache();
  });

  it("auto: compiled timing equals degraded timing, opacity only", () => {
    const compiled = compile(
      { preset: "fade", direction: "top", duration: 600, repeat: 4 },
      resolvePreset,
      true,
    );
    const deg = degraded(
      { preset: "fade", direction: "top", duration: 600, repeat: 4 },
      "auto",
    ) as AnimationConfig;
    expect(compiled.timing.duration).toBe(deg.duration);
    expect(compiled.timing.iterations).toBe(deg.repeat === "forever" ? "infinite" : deg.repeat);
    expect(compiled.keyframes.every((kf) => !("transform" in kf))).toBe(true);
  });

  it("instant: compiled timing equals degraded timing", () => {
    const compiled = compile(
      {
        preset: "fade", direction: "top", swing: true,
        fill: "none",
        reducedMotion: "instant",
      },
      resolvePreset,
      true,
    );
    const deg = degraded(
      {
        preset: "fade", direction: "top", swing: true,
        fill: "none",
        reducedMotion: "instant",
      },
      "instant",
    ) as AnimationConfig;
    expect(compiled.timing.duration).toBe(deg.duration);
    expect(compiled.timing.direction).toBe(deg.swing ? "alternate" : "normal");
    expect(deg.direction).toBe("top"); // spatial direction survives degradation
    expect(compiled.timing.fill).toBe(deg.fill);
    expect(compiled.timing.iterations).toBe(deg.repeat === "forever" ? "infinite" : deg.repeat);
  });

  it("auto: a runtime preset's declared sub-200 ms duration survives the cap", () => {
    // A runtime preset has no PRESET_META row: its declared duration
    // (100 ms) is the bare duration degraded() must cap — not the
    // 600 ms mode default, which would cap to 200 ms instead.
    const def = {
      name: "custom-quick",
      effects: [{ name: "opacity", from: 0, to: 1 }],
      defaults: { duration: 100, easing: "smooth" },
    };
    const compiled = compile(
      { preset: "custom-quick" },
      () => def as never,
      true,
    );
    expect(compiled.timing.duration).toBe(100);
    expect(compiled.timing.iterations).toBe(1);
  });

  it("off is untouched: no degradation without the preference", () => {
    const compiled = compile(
      { preset: "fade", direction: "top", duration: 600, reducedMotion: "off" },
      resolvePreset,
      true,
    );
    expect(compiled.timing.duration).toBe(600);
  });
});

describe("library totalDuration agrees with the demo module", () => {
  const configs: (AnimationConfig | SequenceConfig)[] = [
    { preset: "fade", direction: "top" },
    { preset: "fade" },
    { preset: "pulse", mode: "exit" },
    { preset: "assemble" },
    { preset: "float", repeat: 4 },
    { preset: "fade", direction: "top", duration: "1.5s", delay: "100ms" },
    {
      steps: [
        { config: { preset: "fade", direction: "top" } },
        { config: { preset: "fade", mode: "exit" }, at: 5000 },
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
    it(`matches the demo for ${JSON.stringify(config)}`, () => {
      expect(totalDuration(config)).toBe(demoTotalDuration(config));
      expect(totalDuration(degraded(config, "auto"))).toBe(
        demoTotalDuration(demoDegraded(config, "auto")),
      );
      expect(totalDuration(degraded(config, "instant"))).toBe(
        demoTotalDuration(demoDegraded(config, "instant")),
      );
    });
  }

  it("scheduledTotal and staggerOffset agree with the demo", () => {
    const steps: Step[] = [
      { config: { preset: "fade", direction: "top" } },
      { config: { preset: "fade", mode: "exit" }, at: 5000 },
    ];
    expect(scheduledTotal(steps, "serial", 80)).toBe(
      demoScheduledTotal(steps, "serial", 80),
    );
    expect(scheduledTotal(steps, "parallel", 80)).toBe(
      demoScheduledTotal(steps, "parallel", 80),
    );
    expect(staggerOffset(3, 80)).toBe(demoStaggerOffset(3, 80));
  });
});
