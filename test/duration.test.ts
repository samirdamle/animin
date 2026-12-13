// Tests for totalDuration() — spec §5, Rules K–L, Rule M defaults.
// Duration is computed, never an input: serial = Σ step durations +
// Σ stagger offsets, parallel = max(step durations + offsets).
import { describe, expect, it } from "vitest";
import { totalDuration } from "../src/timing";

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
    expect(totalDuration({ effects: [{ name: "opacity", from: 0, to: 1 }] })).toBe(600);
    expect(totalDuration({ effects: [{ name: "opacity" }], mode: "out" })).toBe(400);
  });

  it("counts a bare assemble step as its one-child floor (600 ms, Rule L, #49)", () => {
    // The pure computation cannot see the children: an assemble step
    // counts 600 ms here, whatever the container holds. The Timeline's
    // totalDuration is the one that counts the expansion (see the
    // assemble-in-sequence tests in svg.test.ts).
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
    expect(totalDuration({ preset: "fade", direction: "top", duration: 800, delay: 100 })).toBe(900);
    expect(totalDuration({ preset: "fade", direction: "top", iterations: 2 })).toBe(1200);
    expect(totalDuration({ preset: "fade", direction: "top", duration: 200, delay: 50, iterations: 3 })).toBe(650);
    expect(totalDuration({ preset: "spin", iterations: "infinite" })).toBe(Infinity);
  });
});

describe("totalDuration: serial sequences (Rule L)", () => {
  it("sums step durations", () => {
    expect(
      totalDuration({
        steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "out" } }],
      }),
    ).toBe(1000);
  });

  it("adds the stagger offset to each step after the first", () => {
    expect(
      totalDuration({
        stagger: { gap: 80 },
        steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "out" } }],
      }),
    ).toBe(1080);
  });

  it("honours absolute `at` offsets", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "out" }, at: 2000 },
        ],
      }),
    ).toBe(2400);
  });

  it("clamps `at` to the cursor — a step never starts before the previous one finishes", () => {
    expect(
      totalDuration({
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "out" }, at: 100 },
        ],
      }),
    ).toBe(1000);
  });
});

describe("totalDuration: parallel sequences (Rule L)", () => {
  it("takes the max step duration", () => {
    expect(
      totalDuration({
        mode: "parallel",
        steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "out" } }],
      }),
    ).toBe(600);
  });

  it("adds stagger offsets per step", () => {
    expect(
      totalDuration({
        mode: "parallel",
        stagger: { gap: 80 },
        steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "spin" } }],
      }),
    ).toBe(2080);
  });

  it("honours `at` offsets", () => {
    expect(
      totalDuration({
        mode: "parallel",
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "fade", mode: "out" }, at: 1500 },
        ],
      }),
    ).toBe(1900);
  });

  it("propagates infinity from any step", () => {
    expect(
      totalDuration({
        mode: "parallel",
        steps: [
          { config: { preset: "fade", direction: "top" } },
          { config: { preset: "spin", iterations: "infinite" } },
        ],
      }),
    ).toBe(Infinity);
  });
});

describe("totalDuration: nested sequences", () => {
  it("recurses into nested sequences", () => {
    expect(
      totalDuration({
        steps: [
          {
            config: {
              steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "out" } }],
            },
          },
          { config: { preset: "fade", direction: "top" } },
        ],
      }),
    ).toBe(1600);
  });

  it("combines nested totals with stagger", () => {
    expect(
      totalDuration({
        stagger: { gap: 80 },
        steps: [
          { config: { preset: "fade", direction: "top" } },
          {
            config: {
              steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "out" } }],
            },
          },
        ],
      }),
    ).toBe(600 + 80 + 1000);
  });
});
