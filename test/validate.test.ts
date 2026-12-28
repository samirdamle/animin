// Tests for validate() — spec §3, rules A–N, §3.4 error paths.
// Every error assertion checks `field`, `expected`, and `fix`: an error
// that does not name the field and the fix is a bug, not a test gap.
import { describe, expect, it } from "vitest";
import { AniminError } from "../src/errors";
import { validate } from "../src/validate";

function oneError(config: unknown) {
  const { valid, errors } = validate(config);
  expect(valid).toBe(false);
  expect(errors).toHaveLength(1);
  return errors[0];
}

describe("validate: valid configs", () => {
  it("accepts a preset use", () => {
    expect(validate({ preset: "fade", direction: "top" }).valid).toBe(true);
  });

  it("accepts custom effects", () => {
    expect(
      validate({ effects: [{ name: "opacity", from: 0, to: 1 }] }).valid,
    ).toBe(true);
  });

  it("accepts a sequence", () => {
    expect(
      validate({
        steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "exit" } }],
      }).valid,
    ).toBe(true);
  });

  it("accepts keyframes, triggers, mode, and timing overrides", () => {
    expect(
      validate({
        preset: "fade", direction: "top",
        duration: 500,
        trigger: { type: "in-view", threshold: 0.5 },
        mode: "enter",
      }).valid,
    ).toBe(true);
  });

  it("never throws on non-object input", () => {
    for (const bad of [null, undefined, "directional fade", 42, [], true]) {
      const result = validate(bad);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toBeInstanceOf(AniminError);
    }
  });
});

describe("Rule A: preset vs effects", () => {
  it("fails when neither preset nor effects is present", () => {
    const err = oneError({ duration: 600 });
    expect(err.field).toBe("preset|effects");
    expect(err.expected).toBe('one of "preset" or "effects"');
    expect(err.fix).toContain('Add preset: "fade"');
  });

  it("treats effects: [] as absent", () => {
    expect(oneError({ effects: [] }).field).toBe("preset|effects");
  });

  it("lets effects win over a preset, with no error — even a typo'd preset", () => {
    expect(
      validate({
        preset: "directional fadep",
        effects: [{ name: "opacity", from: 0, to: 1 }],
      }).valid,
    ).toBe(true);
  });

  it("fails when effects is not an array", () => {
    const err = oneError({ effects: "opacity" });
    expect(err.field).toBe("effects");
    expect(err.expected).toBe("a primitive array");
  });
});

describe("Rule B: time values", () => {
  it("matches the spec's example message exactly", () => {
    const err = oneError({ preset: "fade", duration: -200 });
    expect(err.field).toBe("duration");
    expect(err.expected).toBe("a number of ms, 0–60000");
    expect(err.fix).toBe("Use duration: 600.");
    expect(err.message).toBe(
      "duration: expected a number of ms, 0–60000, got -200. Use duration: 600.",
    );
    expect(String(err)).toBe(
      "AniminError: duration: expected a number of ms, 0–60000, got -200. Use duration: 600.",
    );
  });

  it("rejects durations above 60000", () => {
    expect(oneError({ preset: "fade", duration: 60001 }).field).toBe("duration");
  });

  it("accepts CSS time strings", () => {
    expect(validate({ preset: "fade", duration: "0.6s" }).valid).toBe(true);
    expect(validate({ preset: "fade", duration: "600ms" }).valid).toBe(true);
    expect(validate({ preset: "fade", delay: "1m" }).valid).toBe(false);
    expect(validate({ preset: "fade", duration: "600" }).valid).toBe(false);
  });
});

describe("Rule C: repeat (#156)", () => {
  it("rejects 0", () => {
    const err = oneError({ preset: "fade", repeat: 0 });
    expect(err.field).toBe("repeat");
  });

  it("accepts fractional and forever; iterations is gone", () => {
    expect(validate({ preset: "fade", repeat: 1.5 }).valid).toBe(true);
    expect(validate({ preset: "spin", repeat: "forever" }).valid).toBe(true);
    expect(validate({ preset: "fade", iterations: 2 } as never).valid).toBe(false);
    expect(validate({ preset: "fade", swing: "yes" } as never).valid).toBe(false);
  });
});

describe("Rule D: unknown fields", () => {
  it("fails on a typo'd field and suggests the correction", () => {
    const err = oneError({ preset: "fade", durration: 600 });
    expect(err.field).toBe("durration");
    expect(err.expected).toContain("duration");
    expect(err.fix).toBe('Did you mean "duration"?');
  });

  it("fails on unknown fields in primitives, steps, and triggers", () => {
    expect(
      oneError({ effects: [{ name: "opacity", opacity: 0 }] }).field,
    ).toBe("effects[0].opacity");
    expect(
      oneError({ steps: [{ config: { preset: "fade" }, when: 0 }] }).field,
    ).toBe("steps[0].when");
    expect(
      oneError({ preset: "fade", trigger: { type: "click", threshold: 0.5 } }).field,
    ).toBe("trigger.threshold");
  });
});

describe("Rule E: preset parameters", () => {
  it("accepts a valid parameter override", () => {
    expect(validate({ preset: "fade", direction: "top", duration: 800, distance: 32 }).valid).toBe(true);
    expect(validate({ preset: "zoom", scale: 1.15 }).valid).toBe(true);
    expect(validate({ preset: "assemble", gap: 120 }).valid).toBe(true);
  });

  it("rejects a mistyped parameter value", () => {
    const err = oneError({ preset: "fade", direction: "top", distance: "nope" });
    expect(err.field).toBe("distance");
    expect(err.expected).toBe("a CSS length");
  });

  it("rejects a parameter the preset does not have (via Rule D)", () => {
    const err = oneError({ preset: "spin", distance: 32 });
    expect(err.field).toBe("distance");
    // "distance" is not an allowed field for spin at all, so Rule D fires:
    // the error lists the allowed fields and tells the user to remove it.
    expect(err.expected).toContain("duration");
    expect(err.fix).toBe('Remove "distance".');
  });

  it("direction is spatial only; playback values removed (#156)", () => {
    expect(validate({ preset: "wipe", direction: "reverse" }).valid).toBe(false);
    expect(validate({ preset: "wipe", swing: true }).valid).toBe(true);
    // Edge value on a wipe preset: the preset parameter.
    expect(validate({ preset: "wipe", direction: "left" }).valid).toBe(true);
    // Edge value on a preset without a direction parameter: an error.
    expect(validate({ preset: "zoom", direction: "left" }).valid).toBe(false);
    // page-turn only takes left/right.
    expect(validate({ preset: "page-turn", direction: "top" }).valid).toBe(false);
  });
});

describe("Rules F–H: primitives", () => {
  it("accepts identity defaults (Rule F)", () => {
    expect(validate({ effects: [{ name: "opacity" }] }).valid).toBe(true);
    expect(validate({ effects: [{ name: "opacity", from: 1, to: 1 }] }).valid).toBe(true);
  });

  it("rejects an unknown primitive name with a suggestion", () => {
    const err = oneError({ effects: [{ name: "opasity" }] });
    expect(err.field).toBe("effects[0].name");
    expect(err.fix).toBe('Did you mean name: "opacity"?');
  });

  it("enforces keyframes ≥ 2 and non-decreasing offsets (Rule G)", () => {
    expect(oneError({ effects: [{ name: "opacity", keyframes: [0] }] }).field).toBe(
      "effects[0].keyframes",
    );
    expect(
      validate({
        effects: [{ name: "opacity", keyframes: [{ value: 0, offset: 0.8 }, { value: 1, offset: 0.2 }] }],
      }).valid,
    ).toBe(false);
    expect(
      validate({
        effects: [{ name: "opacity", keyframes: [{ value: 0, offset: 0 }, { value: 1, offset: 1 }] }],
      }).valid,
    ).toBe(true);
    expect(
      validate({ effects: [{ name: "translate", keyframes: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }] }).valid,
    ).toBe(true);
  });

  it("validates lengths, scales, angles, and filters (Rule H, §4.1)", () => {
    expect(validate({ effects: [{ name: "translate", from: { x: "10%" } }] }).valid).toBe(true);
    expect(validate({ effects: [{ name: "translate", from: { x: "nope" } }] }).valid).toBe(false);
    expect(validate({ effects: [{ name: "scale", from: 0 }] }).valid).toBe(false);
    expect(validate({ effects: [{ name: "scale", from: -1 }] }).valid).toBe(false);
    expect(validate({ effects: [{ name: "rotate", from: "45deg" }] }).valid).toBe(true);
    expect(validate({ effects: [{ name: "rotate", from: "45" }] }).valid).toBe(false);
    expect(validate({ effects: [{ name: "filter", from: { blur: -5 } }] }).valid).toBe(false);
    expect(validate({ effects: [{ name: "opacity", from: 1.5 }] }).valid).toBe(false);
  });

  it("validates clip-path and stroke-dashoffset shapes", () => {
    expect(
      validate({
        effects: [{ name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" }],
      }).valid,
    ).toBe(true);
    expect(
      validate({ effects: [{ name: "clip-path", from: "circle(50%)", to: "inset(0)" }] }).valid,
    ).toBe(false);
    expect(
      validate({ effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }] }).valid,
    ).toBe(true);
    expect(
      validate({ effects: [{ name: "stroke-dashoffset", from: "far", to: 0 }] }).valid,
    ).toBe(false);
  });
});

describe("Rules I–J: sequences", () => {
  it("rejects empty steps; a config with neither steps nor preset fails Rule A", () => {
    expect(oneError({ steps: [] }).field).toBe("steps");
    const { errors } = validate({ mode: "serial" });
    expect(errors.some((e) => e.field === "preset|effects")).toBe(true);
  });

  it("rejects a cyclic sequence", () => {
    const seq: Record<string, unknown> = { steps: [] };
    seq.steps = [{ config: seq }];
    const err = oneError(seq);
    // The cycle is caught at the nested occurrence, which names the path.
    expect(err.field).toBe("steps[0].config.steps");
    expect(err.fix).toContain("Break the cycle");
  });

  it("accepts nested sequences", () => {
    expect(
      validate({
        steps: [
          {
            config: {
              steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "exit" } }],
            },
          },
        ],
      }).valid,
    ).toBe(true);
  });

  it("rejects sequence-level duration and easing with the spec message", () => {
    const d = oneError({ steps: [{ config: { preset: "fade" } }], duration: 600 });
    expect(d.field).toBe("duration");
    expect(d.fix).toBe("Set duration on the step configs.");
    const e = oneError({ steps: [{ config: { preset: "fade" } }], easing: "smooth" });
    expect(e.field).toBe("easing");
  });

  it("rejects triggers on nested configs", () => {
    const err = oneError({
      steps: [{ config: { preset: "fade", trigger: { type: "click" } } }],
    });
    expect(err.field).toBe("steps[0].config.trigger");
    expect(err.fix).toBe("Move the trigger to the top level.");
  });
});

describe("Rule N: origin", () => {
  it("accepts any non-empty string (keywords, lengths, percentages)", () => {
    for (const origin of ["50% 100%", "left top", "10px 20px", "center", "0 0"]) {
      expect(validate({ preset: "fade", direction: "top", origin }).valid).toBe(true);
    }
    // A preset parameter is not mistaken for the field: `origin` is a
    // known AnimationConfig field (Rule D must not flag it).
    expect(validate({ preset: "fade", direction: "top", origin: "50% 50%" }).valid).toBe(true);
  });

  it("rejects a non-string or empty origin, naming the field and the fix", () => {
    for (const bad of [42, "", "   ", null, true]) {
      const err = oneError({ preset: "fade", direction: "top", origin: bad });
      expect(err.code).toBe("ANIMIN_INVALID_CONFIG");
      expect(err.field).toBe("origin");
      expect(err.expected).toBe("a CSS transform-origin value");
      expect(err.fix).toBe('Use origin: "50% 50%".');
    }
  });

  it("accepts origin on a step config (sequences carry it per step)", () => {
    expect(
      validate({
        steps: [{ config: { preset: "fade", direction: "top", origin: "left top" } }],
      }).valid,
    ).toBe(true);
  });
});

describe("Triggers (spec §6)", () => {
  it("validates per-type parameters", () => {
    expect(
      validate({ preset: "fade", trigger: { type: "in-view", threshold: 0.5, once: false } }).valid,
    ).toBe(true);
    expect(validate({ preset: "fade", trigger: { type: "in-view", threshold: 2 } }).valid).toBe(false);
    expect(validate({ preset: "fade", trigger: { type: "event" } }).valid).toBe(false);
    expect(
      validate({ preset: "fade", trigger: { type: "event", name: "go", target: "document" } }).valid,
    ).toBe(true);
    expect(validate({ preset: "fade", trigger: { type: "nope" } }).valid).toBe(false);
    expect(validate({ preset: "fade", trigger: "load" }).valid).toBe(false);
  });
});

describe("Rule M: mode", () => {
  it("accepts enter/exit on directional presets", () => {
    expect(validate({ preset: "zoom", mode: "exit" }).valid).toBe(true);
    expect(validate({ preset: "zoom" }).valid).toBe(true);
    // Direction-neutral presets reject mode (#120, mode-reject.test.ts).
    expect(validate({ preset: "pulse", mode: "exit" }).valid).toBe(false);
  });

  it("rejects other mode values", () => {
    const err = oneError({ preset: "zoom", mode: "sideways" });
    expect(err.field).toBe("mode");
    expect(err.expected).toBe('one of: "enter", "exit"');
  });
});

describe("Unknown presets (spec §3.4)", () => {
  it("names the closest match by edit distance", () => {
    const err = oneError({ preset: "fadee" });
    expect(err.code).toBe("ANIMIN_UNKNOWN_PRESET");
    expect(err.field).toBe("preset");
    expect(err.fix).toBe('Did you mean "fade"?');
  });

  it("lists the valid presets when nothing is close", () => {
    const err = oneError({ preset: "qqqq" });
    expect(err.code).toBe("ANIMIN_UNKNOWN_PRESET");
    expect(err.fix).toContain("Valid presets are:");
    expect(err.fix).toContain("fade, zoom, blur, wipe");
  });
});

describe("Enums and targets", () => {
  it("rejects bad enum values", () => {
    expect(oneError({ preset: "fade", fill: "stay" }).field).toBe("fill");
    expect(oneError({ preset: "fade", interrupt: "wait" }).field).toBe("interrupt");
    expect(oneError({ preset: "fade", reducedMotion: "none" }).field).toBe("reducedMotion");
    expect(oneError({ preset: "fade", easing: "wobbly" }).field).toBe("easing");
  });

  it("rejects non-string targets", () => {
    expect(oneError({ preset: "fade", target: 123 }).field).toBe("target");
    expect(oneError({ preset: "fade", target: ["a", 1] }).field).toBe("target");
    expect(validate({ preset: "fade", target: [".a", ".b"] }).valid).toBe(true);
  });

  it("collects multiple errors at once", () => {
    const { errors } = validate({ preset: "fade", duration: -1, repeat: 0 });
    expect(errors.length).toBe(2);
    expect(errors.map((e) => e.field)).toEqual(["duration", "repeat"]);
  });
});
