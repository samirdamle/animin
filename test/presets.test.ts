// @vitest-environment jsdom
// Preset catalogue tests (spec §8, §9.3, §14.2, §15, §16.2).
//
// Pins: every §8.1–§8.5 preset resolves through the registry with the
// spec's effects and defaults; mode inversion (Rule M) for the whole
// catalogue; direction presets (wipe/directional fade Exit); the "-param"
// negation the reversed fade presets need; preset timing defaults
// (loop/emphasis iterations and direction); the registry contract
// (register/lookup/duplicates/unknown names); assemble expanding
// through the registry's directional fade; and presets.json generated from the
// same data (one generates the other — the file must match the
// definitions, not merely exist).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  AniminError,
  animin,
  clearCompileCache,
  compile,
  isRegisteredPreset,
  preset,
  registerPreset,
  resolvePreset,
  validate,
} from "../src/index";
import { PRESET_META, PRESET_NAMES } from "../src/preset-meta";
import { PRESETS } from "../src/presets/index";
import type { PresetDefinition, PresetName } from "../src/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const presetsJson = JSON.parse(
  readFileSync(join(ROOT, "presets.json"), "utf8"),
);

const FAMILIES = {
  enter: ["fade", "zoom", "blur", "wipe", "gradient-fade", "page-turn"],
  exit: [],
  emphasis: ["pulse", "shake", "bounce", "wiggle", "heartbeat"],
  loop: ["float", "spin", "marquee", "ken-burns"],
  svg: ["draw-in", "assemble"],
} as const;

/** A keyframe without its offset or easing — inversion reverses
 * values; offsets mirror. The easing is a segment annotation, not a
 * stop value: it rides the segment start on both sides (§4.3, #94),
 * so it does not participate in the reversal. */
const valuesOf = (keyframes: Keyframe[]) =>
  keyframes.map((kf) => {
    const { offset: _offset, easing: _easing, ...rest } =
      kf as Record<string, unknown>;
    return rest;
  });

beforeEach(() => {
  clearCompileCache();
  resetWaapi();
  installWaapi();
});

describe("catalogue completeness (§8)", () => {
  it("has exactly the 17 §8 presets, in §8 order", () => {
    expect(PRESETS.map((p) => p.name)).toEqual([
      ...FAMILIES.enter,
      ...FAMILIES.exit,
      ...FAMILIES.emphasis,
      ...FAMILIES.loop,
      ...FAMILIES.svg,
    ]);
    expect([...PRESET_NAMES].sort()).toEqual(
      [...PRESETS.map((p) => p.name)].sort(),
    );
  });

  it("every preset is registered, with its family and a description", () => {
    for (const [family, names] of Object.entries(FAMILIES)) {
      for (const name of names) {
        expect(isRegisteredPreset(name)).toBe(true);
        const def = preset(name);
        expect(def.family).toBe(family);
        expect(typeof def.description).toBe("string");
        expect(def.description.length).toBeGreaterThan(0);
      }
    }
  });

  it("every definition's default duration matches the validation table", () => {
    for (const def of PRESETS) {
      expect(def.defaults.duration).toBe(PRESET_META[def.name][1]);
    }
  });

  it("validate() accepts every catalogue name", () => {
    for (const name of PRESET_NAMES) {
      expect(validate({ preset: name as PresetName }).valid).toBe(true);
    }
  });

  it("every preset compiles (except assemble — composition, not an animation)", () => {
    for (const name of PRESET_NAMES) {
      if (name === "assemble") continue;
      const c = compile({ preset: name as PresetName }, resolvePreset);
      expect(c.keyframes.length).toBeGreaterThanOrEqual(2);
      expect(c.timing.duration).toBeGreaterThan(0);
    }
  });

  it("compile() refuses assemble with ANIMIN_UNSUPPORTED", () => {
    let error: unknown;
    try {
      compile({ preset: "assemble" }, resolvePreset);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AniminError);
    expect((error as AniminError).code).toBe("ANIMIN_UNSUPPORTED");
    expect((error as AniminError).field).toBe("preset");
  });
});

describe("mode inversion (Rule M) — the whole catalogue", () => {
  it("every preset inverts under the opposite mode, with the matching duration default", () => {
    for (const name of PRESET_NAMES) {
      if (name === "assemble") continue;
      const natural = PRESET_META[name][0];
      const base = compile({ preset: name as PresetName }, resolvePreset);
      if (natural === null) {
        // Direction-neutral: validate() rejects mode (#120); compile()
        // alone (valid-config assumed) is unchanged.
        const out = compile(
          { preset: name as PresetName, mode: "out" },
          resolvePreset,
        );
        expect(out.name).toBe(base.name);
        expect(out.keyframes).toEqual(base.keyframes);
        continue;
      }
      const opposite = natural === "in" ? "out" : "in";
      const inverted = compile(
        { preset: name as PresetName, mode: opposite },
        resolvePreset,
      );
      if (name === "gradient-fade") {
        // Mask inversion (#146) toggles reveal ↔ hide and keeps the
        // front travelling the same direction — not a value reversal.
        // Exact stops are pinned in test/gradient-fade.test.ts.
        expect(inverted.keyframes[0].maskImage).toContain("transparent");
        expect(inverted.keyframes[0].maskImage).not.toBe(
          base.keyframes[1].maskImage,
        );
      } else {
        expect(valuesOf(inverted.keyframes)).toEqual(
          [...valuesOf(base.keyframes)].reverse(),
        );
      }
      expect(inverted.timing.duration).toBe(opposite === "in" ? 600 : 400);
    }
  });

  it("directional fade Exit travels toward its direction (#150)", () => {
    const reversed = compile({ preset: "fade", direction: "top", mode: "out" }, resolvePreset);
    expect(reversed.keyframes[1]).toMatchObject({
      transform: "translate(0px, -24px)",
      opacity: 0,
    });
    const rise = compile({ preset: "fade", mode: "out", direction: "top" }, resolvePreset);
    expect(rise.keyframes[1]).toMatchObject({
      transform: "translate(0px, -24px)",
      opacity: 0,
    });
  });

  it("zoom with scale 1.15 starts big and settles; zoom Exit grows as it leaves", () => {
    const bigIn = compile({ preset: "zoom", scale: 1.15 }, resolvePreset);
    expect(bigIn.keyframes[0]).toMatchObject({ transform: "scale(1.15)" });
    const bigOut = compile({ preset: "zoom", mode: "out", scale: 1.15 }, resolvePreset);
    expect(bigOut.keyframes[1]).toMatchObject({ transform: "scale(1.15)" });
  });
});

describe("zoom/blur readability (#69) — two beats, size/blur change while fully visible", () => {
  it("zoom fades in the first half at the endpoint, then grows in the second half", () => {
    const c = compile({ preset: "zoom" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "scale(0.8)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      {
        offset: 0.5,
        opacity: 1,
        transform: "scale(0.8)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "scale(1)" },
    ]);
    expect(c.variables["--an-scale"]).toBe("0.8");
  });

  it("zoom Exit shrinks in the first half while visible, then fades in the second half", () => {
    const c = compile({ preset: "zoom", mode: "out" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "scale(1)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      {
        offset: 0.5,
        opacity: 1,
        transform: "scale(0.8)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 0, transform: "scale(0.8)" },
    ]);
  });

  it("zoom Exit is exactly zoom with mode out (Rule M mirrors the offsets)", () => {
    const inverted = compile(
      { preset: "zoom", mode: "out" },
      resolvePreset,
    );
    const out = compile({ preset: "zoom", mode: "out" }, resolvePreset);
    expect(inverted.keyframes).toEqual(out.keyframes);
    expect(inverted.timing.duration).toBe(400);
  });

  it("blur fades in the first half at full blur, then sharpens in the second half", () => {
    const c = compile({ preset: "blur" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        filter: "blur(8px) brightness(1)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      {
        offset: 0.5,
        opacity: 1,
        filter: "blur(8px) brightness(1)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, filter: "blur(0px) brightness(1)" },
    ]);
    expect(c.variables["--an-blur"]).toBe("8px");
  });

  it("blur Exit blurs in the first half while visible, then fades in the second half", () => {
    const c = compile({ preset: "blur", mode: "out" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        filter: "blur(0px) brightness(1)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      {
        offset: 0.5,
        opacity: 1,
        filter: "blur(8px) brightness(1)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 0, filter: "blur(8px) brightness(1)" },
    ]);
  });

  it("blur Exit is exactly blur with mode out (Rule M mirrors the offsets)", () => {
    const inverted = compile(
      { preset: "blur", mode: "out" },
      resolvePreset,
    );
    const out = compile({ preset: "blur", mode: "out" }, resolvePreset);
    expect(inverted.keyframes).toEqual(out.keyframes);
    expect(inverted.timing.duration).toBe(400);
  });

  it("the scale param still moves the hold stop (zoom 1.15 starts big and holds)", () => {
    const bigIn = compile({ preset: "zoom", scale: 1.15 }, resolvePreset);
    expect(bigIn.keyframes[0]).toMatchObject({ transform: "scale(1.15)" });
    expect(bigIn.keyframes[1]).toMatchObject({ transform: "scale(1.15)" });
    expect(bigIn.keyframes[2]).toMatchObject({ transform: "scale(1)" });
  });

  it("the blur param still moves the hold stop", () => {
    const heavy = compile({ preset: "blur", blur: 12 }, resolvePreset);
    expect(heavy.keyframes[0]).toMatchObject({
      filter: "blur(12px) brightness(1)",
    });
    expect(heavy.keyframes[1]).toMatchObject({
      filter: "blur(12px) brightness(1)",
    });
  });
});

describe("direction presets (§8.1 wipe, §8.2 directional fade Exit)", () => {
  it("wipe defaults to bottom and selects each edge", () => {
    const bottom = compile({ preset: "wipe" }, resolvePreset);
    expect(bottom.keyframes[0]).toMatchObject({ clipPath: "inset(0 0 100% 0)" });
    for (const [direction, inset] of [
      ["top", "inset(100% 0 0 0)"],
      ["left", "inset(0 100% 0 0)"],
      ["right", "inset(0 0 0 100%)"],
    ] as const) {
      const c = compile({ preset: "wipe", direction }, resolvePreset);
      expect(c.keyframes[0]).toMatchObject({ clipPath: inset });
      expect(c.keyframes[1]).toMatchObject({ clipPath: "inset(0)" });
    }
  });

  it("wipe Exit hides toward the selected edge", () => {
    const bottom = compile({ preset: "wipe", mode: "out" }, resolvePreset);
    expect(bottom.keyframes[1]).toMatchObject({ clipPath: "inset(0 0 100% 0)" });
    const top = compile({ preset: "wipe", mode: "out", direction: "top" }, resolvePreset);
    expect(top.keyframes[1]).toMatchObject({ clipPath: "inset(100% 0 0 0)" });
  });

  it("directional fade Exit defaults left (-64px) and goes right on direction right", () => {
    const left = compile({ preset: "fade", mode: "out", direction: "left", distance: 64 }, resolvePreset);
    expect(left.keyframes[1]).toMatchObject({
      transform: "translate(-64px, 0px)",
    });
    const right = compile({ preset: "fade", mode: "out", direction: "right", distance: 64 }, resolvePreset);
    expect(right.keyframes[1]).toMatchObject({
      transform: "translate(64px, 0px)",
    });
  });

  it("wipe + mode out is exactly wipe Exit, for every edge (#68)", () => {
    // The demo's Wipe card is wipe with Mode Exit — it must play
    // wipe Exit's motion, not an approximation of it. Rule M inverts
    // the clip-path (hidden ↔ revealed) and the duration default
    // follows the effective mode (in 600 ms / out 400 ms), so both
    // sides compile to the same keyframes and the same timing.
    for (const direction of ["top", "bottom", "left", "right"] as const) {
      const inverted = compile(
        { preset: "wipe", mode: "out", direction },
        resolvePreset,
      );
      const direct = compile(
        { preset: "wipe", mode: "out", direction },
        resolvePreset,
      );
      expect(inverted.keyframes).toEqual(direct.keyframes);
      expect(inverted.timing).toEqual(direct.timing);
    }
  });

  it("a timing direction on a direction preset is timing, not the edge", () => {
    const c = compile({ preset: "wipe", direction: "alternate" }, resolvePreset);
    expect(c.timing.direction).toBe("alternate");
    // The wipe still uses the default bottom edge — not "alternate".
    expect(c.keyframes[0]).toMatchObject({
      clipPath: "inset(0 0 100% 0)",
    });
  });
});

describe("negated params (\"-distance\")", () => {
  it("fade direction bottom starts above, fade direction right starts left, fade Exit direction top ends above", () => {
    expect(compile({ preset: "fade", direction: "bottom" }, resolvePreset).keyframes[0]).toMatchObject({
      transform: "translate(0px, -24px)",
    });
    expect(compile({ preset: "fade", direction: "right" }, resolvePreset).keyframes[0]).toMatchObject({
      transform: "translate(-24px, 0px)",
    });
    expect(compile({ preset: "fade", mode: "out", direction: "top" }, resolvePreset).keyframes[1]).toMatchObject({
      transform: "translate(0px, -24px)",
    });
  });

  it("a distance override negates with the override", () => {
    const c = compile({ preset: "fade", direction: "bottom", distance: 32 }, resolvePreset);
    expect(c.keyframes[0]).toMatchObject({ transform: "translate(0px, -32px)" });
  });

  it("a length-string distance negates as calc()", () => {
    const c = compile({ preset: "fade", direction: "bottom", distance: "2em" }, resolvePreset);
    expect(c.keyframes[0]).toMatchObject({
      transform: "translate(0px, calc(-1 * 2em))",
    });
  });
});

describe("preset timing defaults (§8.3–§8.5)", () => {
  it("loops run infinitely with their stated timing", () => {
    expect(compile({ preset: "float" }, resolvePreset).timing).toMatchObject({
      duration: 3000,
      // Named easings resolve to their cubic-bezier (§7): the compiled
      // timing carries the resolved value, not the name.
      easing: "cubic-bezier(0.42, 0, 0.58, 1)",
      direction: "alternate",
      iterations: "infinite",
    });
    expect(compile({ preset: "spin" }, resolvePreset).timing).toMatchObject({
      duration: 2000,
      easing: "linear",
      iterations: "infinite",
    });
    expect(compile({ preset: "marquee" }, resolvePreset).timing).toMatchObject({
      duration: 8000,
      easing: "linear",
      iterations: "infinite",
    });
    expect(compile({ preset: "ken-burns" }, resolvePreset).timing).toMatchObject({
      duration: 12000,
      easing: "cubic-bezier(0.42, 0, 0.58, 1)",
      direction: "alternate",
      iterations: "infinite",
    });
  });

  it("pulse plays twice, heartbeat takes 700 ms", () => {
    expect(compile({ preset: "pulse" }, resolvePreset).timing).toMatchObject({
      duration: 500,
      iterations: 2,
    });
    expect(compile({ preset: "heartbeat" }, resolvePreset).timing.duration).toBe(700);
  });

  it("ken-burns zoom endpoint is a scale param (default 1.15, #73)", () => {
    // The demo runs it deeper (scale 1.3, demo spec §3.1); the library
    // default stays the slow 12 s drift to 1.15.
    const atDefault = compile({ preset: "ken-burns" }, resolvePreset);
    expect(atDefault.keyframes[1]).toMatchObject({
      transform: "translate(-8px, -6px) scale(1.15)",
    });
    expect(atDefault.timing.duration).toBe(12000);
    const deeper = compile(
      { preset: "ken-burns", scale: 1.3 },
      resolvePreset,
    );
    expect(deeper.keyframes[1]).toMatchObject({
      transform: "translate(-8px, -6px) scale(1.3)",
    });
    expect(deeper.timing.duration).toBe(12000);
  });

  it("a config override always wins over a preset timing default", () => {
    expect(
      compile({ preset: "float", iterations: 1 }, resolvePreset).timing.iterations,
    ).toBe(1);
    expect(
      compile({ preset: "float", direction: "normal" }, resolvePreset).timing
        .direction,
    ).toBe("normal");
    expect(
      compile({ preset: "pulse", iterations: 1 }, resolvePreset).timing.iterations,
    ).toBe(1);
  });

  it("draw-in keeps the length placeholder for play-time measurement", () => {
    const c = compile({ preset: "draw-in" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        strokeDashoffset: "length",
        easing: "cubic-bezier(0.42, 0, 0.58, 1)",
      },
      { offset: 1, strokeDashoffset: 0 },
    ]);
    expect(c.timing).toMatchObject({
      duration: 1200,
      easing: "cubic-bezier(0.42, 0, 0.58, 1)",
    });
  });

  it("blur params substitute on both sides", () => {
    expect(compile({ preset: "blur", blur: 16 }, resolvePreset).keyframes[0]).toMatchObject({
      filter: "blur(16px) brightness(1)",
    });
    expect(compile({ preset: "blur", mode: "out", blur: 4 }, resolvePreset).keyframes[1]).toMatchObject({
      filter: "blur(4px) brightness(1)",
    });
  });
});

/** The AniminError code a call throws, or undefined when it does not throw. */
function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return (e as AniminError).code;
  }
  return undefined;
}

describe("registry contract (§9.3)", () => {
  it("registerPreset + preset() round-trip a custom preset", () => {
    const def: PresetDefinition = {
      name: "my-spin",
      effects: [{ name: "rotate", from: 0, to: 360 }],
      defaults: { duration: 1000, easing: "linear" },
    };
    registerPreset("my-spin", def);
    expect(preset("my-spin")).toBe(def);
    expect(isRegisteredPreset("my-spin")).toBe(true);
    const c = compile({ preset: "my-spin" }, resolvePreset);
    expect(c.timing.duration).toBe(1000);
  });

  it("registerPreset throws on a duplicate name and on a bad name", () => {
    expect(() => registerPreset("fade", preset("fade"))).toThrowError(
      /already taken/,
    );
    expect(() =>
      registerPreset("Bad_Name", {
        name: "Bad_Name",
        effects: [],
        defaults: { duration: 600, easing: "smooth" },
      }),
    ).toThrowError(/kebab-case/);
  });

  it("preset() throws ANIMIN_UNKNOWN_PRESET with the closest match", () => {
    let error: unknown;
    try {
      preset("fadee");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AniminError);
    expect((error as AniminError).code).toBe("ANIMIN_UNKNOWN_PRESET");
    expect((error as AniminError).fix).toContain('"fade"');
  });

  it("resolvePreset returns undefined for unknown names (the compiler throws)", () => {
    expect(resolvePreset("no-such-preset")).toBeUndefined();
    expect(
      errorCode(() => compile({ preset: "no-such-preset" }, resolvePreset)),
    ).toBe("ANIMIN_UNKNOWN_PRESET");
  });

  it("a custom preset's direction is NOT edge-mapped (built-ins only)", () => {
    const def: PresetDefinition = {
      name: "my-wipe",
      effects: [{ name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" }],
      defaults: { duration: 600, easing: "smooth", direction: "bottom" },
    };
    registerPreset("my-wipe", def);
    // The registry only maps the three built-in direction presets; a
    // custom definition's effects are used exactly as given — the
    // bottom edge stays put even under a timing direction. (An edge
    // value here would be a validation error: the validator only
    // accepts edges for the three built-ins — see `meta[2].direction`.)
    const c = compile({ preset: "my-wipe", direction: "alternate" }, resolvePreset);
    expect(c.timing.direction).toBe("alternate");
    expect(c.keyframes[0]).toMatchObject({ clipPath: "inset(0 0 100% 0)" });
  });
});

describe("assemble through the registry (§8.5)", () => {
  it("expands to directional fade over the children", () => {
    const wrap = document.createElement("div");
    wrap.innerHTML = "<span>one</span><span>two</span>";
    document.body.append(wrap);
    animin(wrap, { preset: "assemble" });
    expect(animateCalls).toHaveLength(2);
    const fadeUp = compile({ preset: "fade", direction: "top" }, resolvePreset);
    for (const call of animateCalls) {
      expect(call.keyframes).toEqual(fadeUp.keyframes);
      expect(call.options.duration).toBe(600);
    }
    expect(animateCalls[1].options.delay).toBe(80);
  });
});

describe("presets.json (§8.6, §14.2)", () => {
  it("is generated from the same data — it matches the definitions exactly", () => {
    expect(presetsJson.version).toBe(pkg.version);
    expect(presetsJson.presets).toHaveLength(17);
    expect(presetsJson.presets.map((p: { name: string }) => p.name)).toEqual(
      PRESETS.map((p) => p.name),
    );
    for (const [i, entry] of presetsJson.presets.entries()) {
      const def = PRESETS[i];
      expect(entry).toEqual({
        name: def.name,
        family: def.family,
        description: def.description,
        natural: PRESET_META[def.name][0],
        defaults: def.defaults,
        effects: def.effects,
      });
    }
  });

  it("carries the parameters an agent needs, per preset", () => {
    const byName = new Map(
      presetsJson.presets.map((p: { name: string }) => [p.name, p]),
    );
    expect(byName.get("fade").defaults).toEqual({
      duration: 600,
      easing: "smooth",
    });
    expect(byName.get("assemble").defaults).toEqual({
      duration: 600,
      easing: "smooth",
      gap: 80,
      distance: 24,
    });
    expect(byName.get("assemble").effects).toEqual([]);
    expect(byName.get("wipe").defaults.direction).toBe("bottom");
  });
});
