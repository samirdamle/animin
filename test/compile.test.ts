// Compiler tests (spec §4.3, §14.3, §16.2): determinism, dedup,
// WAAPI-vs-declarative equivalence, cache behaviour, variable output,
// mode inversion, preset resolution, and error paths.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __compileCache,
  clearCompileCache,
  compile,
  fnv1aHex,
  keyframeName,
} from "../src/index";
import { AniminError } from "../src/index";
import type { AnimationConfig, PresetDefinition } from "../src/index";

// A directional-fade-shaped definition, as step 9 will author it: the translate
// `y` is the bare param name "distance", substituted by the compiler
// from the config override or the definition default.
const FADE_UP_DEF: PresetDefinition = {
  name: "fade",
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "translate", from: { x: 0, y: "distance" }, to: { x: 0, y: 0 } },
  ],
  defaults: { duration: 600, easing: "smooth", distance: 24 },
};

const SPIN_DEF: PresetDefinition = {
  name: "spin",
  effects: [{ name: "rotate", from: 0, to: 360 }],
  defaults: { duration: 2000, easing: "linear" },
};

// A zoom-shaped definition: two beats — the fade completes in the
// first half while the scale holds, then the scale grows in the
// second half (§8.1, #69). The multi-beat shape is what the
// per-keyframe easing tests (§4.3, #94) pin.
const ZOOM_IN_DEF: PresetDefinition = {
  name: "zoom",
  effects: [
    { name: "opacity", keyframes: [0, 1, 1] },
    { name: "scale", keyframes: [0.8, 0.8, 1] },
  ],
  defaults: { duration: 600, easing: "smooth" },
};

const resolvePreset = (name: string): PresetDefinition | undefined =>
  name === "fade"
    ? FADE_UP_DEF
    : name === "spin"
      ? SPIN_DEF
      : name === "zoom"
        ? ZOOM_IN_DEF
        : undefined;

const SMOOTH = "cubic-bezier(0.22, 1, 0.36, 1)";

beforeEach(() => {
  clearCompileCache();
});

describe("fnv1aHex", () => {
  it("matches the standard FNV-1a 32-bit test vectors", () => {
    expect(fnv1aHex("")).toBe("811c9dc5");
    expect(fnv1aHex("a")).toBe("e40c292c");
    expect(fnv1aHex("foobar")).toBe("bf9cf968");
  });
});

describe("determinism and dedup", () => {
  it("same config → same name, same keyframes, same object (cache)", () => {
    const cfg: AnimationConfig = { preset: "fade", direction: "top" };
    const a = compile(cfg, resolvePreset);
    const b = compile({ preset: "fade", direction: "top" }, resolvePreset);
    expect(a.name).toBe(b.name);
    expect(a.keyframes).toEqual(b.keyframes);
    expect(a.timing).toEqual(b.timing);
    expect(a.variables).toEqual(b.variables);
    expect(a.cssText).toBe(b.cssText);
    expect(a).toBe(b);
    expect(__compileCache.size).toBe(1);
  });

  it("key order in the config does not change the name (canonical JSON)", () => {
    const a = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], duration: 600 },
      resolvePreset,
    );
    const b = compile(
      { duration: 600, effects: [{ name: "opacity", from: 0, to: 1 }] },
      resolvePreset,
    );
    expect(a.name).toBe(b.name);
    expect(a.cssText).toBe(b.cssText);
  });

  it("different configs get different names and cache entries", () => {
    const a = compile({ preset: "fade", direction: "top" }, resolvePreset);
    const b = compile({ preset: "spin" }, resolvePreset);
    expect(a.name).not.toBe(b.name);
    expect(__compileCache.size).toBe(2);
  });

  it("does not mutate the input config", () => {
    const cfg = Object.freeze({
      preset: "fade", direction: "top",
      effects: undefined,
    }) as AnimationConfig;
    expect(() => compile(cfg, resolvePreset)).not.toThrow();
  });

  it("carries an explicit origin through, and names configs apart by it", () => {
    const base = { preset: "fade", direction: "top" } as AnimationConfig;
    const plain = compile(base, resolvePreset);
    expect(plain.origin).toBeUndefined();
    const a = compile({ preset: "fade", direction: "top", origin: "50% 100%" }, resolvePreset);
    const b = compile({ preset: "fade", direction: "top", origin: "50% 100%" }, resolvePreset);
    const c = compile({ preset: "fade", direction: "top", origin: "left top" }, resolvePreset);
    expect(a.origin).toBe("50% 100%");
    // Same origin → same cached object; a different origin is a
    // different compiled animation (the keyframe text alone cannot
    // tell them apart — §4.3), so it gets a different name.
    expect(a).toBe(b);
    expect(a.name).not.toBe(c.name);
    expect(a.name).not.toBe(plain.name);
    // And the no-origin name is unchanged by the origin-aware hash:
    // `canonicalJson` drops `undefined`, so existing names are stable.
    expect(plain.name).toBe(keyframeName(plain.keyframes, plain.timing));
  });
});

describe("directional fade compilation", () => {
  it("compiles the shared keyframe representation + timing + variables", () => {
    const c = compile({ preset: "fade", direction: "top" }, resolvePreset);
    expect(c.name).toMatch(/^an-[0-9a-f]{6}$/);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "translate(0px, 24px)",
        easing: SMOOTH,
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(c.timing).toEqual({
      duration: 600,
      delay: 0,
      easing: SMOOTH,
      iterations: 1,
      direction: "normal",
      fill: "both",
    });
    expect(c.variables).toEqual({
      "--an-duration": "600ms",
      "--an-delay": "0ms",
      "--an-easing": SMOOTH,
      "--an-iterations": "1",
      "--an-x": "0px",
      "--an-y": "24px",
      "--an-distance": "24px",
    });
    expect(c.cssText).toBe(
      `@keyframes ${c.name}{0%{opacity:0;transform:translate(var(--an-x, 0px), var(--an-y, 24px));animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}100%{opacity:1;transform:translate(0px, 0px)}}`,
    );
  });

  it("applies a preset-parameter override (distance)", () => {
    const c = compile({ preset: "fade", direction: "top", distance: 32 }, resolvePreset);
    expect(c.keyframes[0]).toEqual({
      offset: 0,
      opacity: 0,
      transform: "translate(0px, 32px)",
      easing: SMOOTH,
    });
    expect(c.variables["--an-y"]).toBe("32px");
    expect(c.variables["--an-distance"]).toBe("32px");
  });

  it("uses the preset's default easing when the config has none", () => {
    const c = compile({ preset: "spin" }, resolvePreset);
    expect(c.timing).toMatchObject({ duration: 2000, easing: "linear" });
    expect(c.keyframes).toEqual([
      { offset: 0, transform: "rotate(0deg)", easing: "linear" },
      { offset: 1, transform: "rotate(360deg)" },
    ]);
  });
});

describe("mode inversion (Rule M)", () => {
  it("mode: out swaps from ↔ to and follows the out duration default", () => {
    const c = compile({ preset: "fade", direction: "top", mode: "out" }, resolvePreset);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "translate(0px, 0px)",
        easing: SMOOTH,
      },
      { offset: 1, opacity: 0, transform: "translate(0px, 24px)" },
    ]);
    expect(c.timing.duration).toBe(400);
  });

  it("mode: in on an enter preset is the natural direction", () => {
    const natural = compile({ preset: "fade", direction: "top" }, resolvePreset);
    const inMode = compile({ preset: "fade", direction: "top", mode: "in" }, resolvePreset);
    expect(inMode.name).toBe(natural.name);
    expect(inMode.keyframes).toEqual(natural.keyframes);
  });

  it("reverses multi-keyframe arrays with mirrored offsets", () => {
    const c = compile(
      {
        effects: [
          {
            name: "translate",
            keyframes: [
              { x: 0, y: 0 },
              { x: 10, y: 0 },
              { x: 20, y: 0 },
            ],
          },
        ],
        mode: "out",
      },
      resolvePreset,
    );
    // Asymmetric values prove the reversal: ends swap, middle stays.
    expect(c.keyframes).toEqual([
      { offset: 0, transform: "translate(20px, 0px)", easing: SMOOTH },
      { offset: 0.5, transform: "translate(10px, 0px)", easing: SMOOTH },
      { offset: 1, transform: "translate(0px, 0px)" },
    ]);
  });
});

describe("primitives", () => {
  it("merges transform primitives in the locked order translate → rotate → scale", () => {
    const c = compile(
      {
        effects: [
          { name: "scale", from: 2, to: 1 },
          { name: "rotate", from: 45, to: 0 },
          { name: "translate", from: { x: 10, y: 20 }, to: { x: 0, y: 0 } },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        transform: "translate(10px, 20px) rotate(45deg) scale(2)",
        easing: SMOOTH,
      },
      {
        offset: 1,
        transform: "translate(0px, 0px) rotate(0deg) scale(1)",
      },
    ]);
  });

  it("supports scale { x, y } and rotate angle strings", () => {
    const c = compile(
      {
        effects: [
          { name: "scale", from: { x: 2, y: 0.5 }, to: { x: 1, y: 1 } },
          { name: "rotate", from: "0.5turn", to: "1turn" },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes[0].transform).toBe("rotate(0.5turn) scale(2, 0.5)");
  });

  it("merges filter blur + brightness into one filter property", () => {
    const c = compile(
      {
        effects: [
          { name: "filter", from: { blur: 8 }, to: { blur: 0 } },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, filter: "blur(8px) brightness(1)", easing: SMOOTH },
      { offset: 1, filter: "blur(0px) brightness(1)" },
    ]);
    expect(c.variables["--an-blur"]).toBe("8px");
    expect(c.cssText).toContain("blur(var(--an-blur, 8px))");
  });

  it("compiles clip-path inset strings", () => {
    const c = compile(
      {
        effects: [
          {
            name: "clip-path",
            from: "inset(0 0 100% 0)",
            to: "inset(0)",
          },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, clipPath: "inset(0 0 100% 0)", easing: SMOOTH },
      { offset: 1, clipPath: "inset(0)" },
    ]);
    expect(c.variables["--an-clip"]).toBe("inset(0 0 100% 0)");
    expect(c.cssText).toContain(
      "clip-path:var(--an-clip, inset(0 0 100% 0))",
    );
  });

  it("passes stroke-dashoffset 'length' through for play-time resolution", () => {
    const c = compile(
      {
        effects: [
          { name: "stroke-dashoffset", from: "length", to: 0 },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, strokeDashoffset: "length", easing: SMOOTH },
      { offset: 1, strokeDashoffset: 0 },
    ]);
    expect(c.variables["--an-dash"]).toBe("length");
  });

  it("fills missing from/to with the identity default (Rule F)", () => {
    const c = compile(
      { effects: [{ name: "opacity", to: 0 }] },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 1, easing: SMOOTH },
      { offset: 1, opacity: 0 },
    ]);
  });

  it("expands keyframes arrays with evenly spaced offsets", () => {
    const c = compile(
      {
        effects: [
          {
            name: "translate",
            keyframes: [
              { x: -8, y: 0 },
              { x: 8, y: 0 },
              { x: 0, y: 0 },
            ],
          },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, transform: "translate(-8px, 0px)", easing: SMOOTH },
      { offset: 0.5, transform: "translate(8px, 0px)", easing: SMOOTH },
      { offset: 1, transform: "translate(0px, 0px)" },
    ]);
  });

  it("honours explicit { value, offset } entries", () => {
    const c = compile(
      {
        effects: [
          {
            name: "opacity",
            keyframes: [
              { value: 0, offset: 0 },
              { value: 1, offset: 0.25 },
              { value: 0, offset: 1 },
            ],
          },
        ],
      },
      resolvePreset,
    );
    expect(c.keyframes.map((k) => [k.offset, k.opacity])).toEqual([
      [0, 0],
      [0.25, 1],
      [1, 0],
    ]);
  });

  it("merges stops across primitives, holding the last value", () => {
    const c = compile(
      {
        effects: [
          { name: "opacity", from: 0, to: 1 },
          {
            name: "translate",
            keyframes: [
              { x: 0, y: 0 },
              { x: 0, y: 10 },
              { x: 0, y: 0 },
            ],
          },
        ],
      },
      resolvePreset,
    );
    // Three stops (0, 0.5, 1); opacity holds its from value at 0.5.
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "translate(0px, 0px)",
        easing: SMOOTH,
      },
      {
        offset: 0.5,
        opacity: 0,
        transform: "translate(0px, 10px)",
        easing: SMOOTH,
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
  });
});

describe("timing", () => {
  it("resolves easings: named → value, raw strings pass through", () => {
    const linear = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], easing: "linear" },
      resolvePreset,
    );
    expect(linear.timing.easing).toBe("linear");
    const raw = compile(
      {
        effects: [{ name: "opacity", from: 0, to: 1 }],
        easing: "cubic-bezier(0.1, 0.2, 0.3, 0.4)",
      },
      resolvePreset,
    );
    expect(raw.timing.easing).toBe("cubic-bezier(0.1, 0.2, 0.3, 0.4)");
    const easeIn = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], easing: "ease-in" },
      resolvePreset,
    );
    expect(easeIn.timing.easing).toBe("cubic-bezier(0.42, 0, 1, 1)");
  });

  it("duration defaults follow the effective mode; explicit wins", () => {
    const out = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], mode: "out" },
      resolvePreset,
    );
    expect(out.timing.duration).toBe(400);
    const explicit = compile(
      {
        effects: [{ name: "opacity", from: 0, to: 1 }],
        mode: "out",
        duration: "0.8s",
      },
      resolvePreset,
    );
    expect(explicit.timing.duration).toBe(800);
  });

  it("carries delay, iterations, direction, and fill into timing", () => {
    const c = compile(
      {
        effects: [{ name: "opacity", from: 0, to: 1 }],
        delay: 100,
        iterations: "infinite",
        direction: "alternate",
        fill: "forwards",
      },
      resolvePreset,
    );
    expect(c.timing).toMatchObject({
      delay: 100,
      iterations: "infinite",
      direction: "alternate",
      fill: "forwards",
    });
    expect(c.variables["--an-iterations"]).toBe("infinite");
    expect(c.variables["--an-delay"]).toBe("100ms");
  });
});

describe("errors", () => {
  it("throws ANIMIN_UNKNOWN_PRESET with a did-you-mean fix", () => {
    let caught: unknown;
    try {
      compile({ preset: "fadee" }, resolvePreset);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AniminError);
    const err = caught as AniminError;
    expect(err.code).toBe("ANIMIN_UNKNOWN_PRESET");
    expect(err.field).toBe("preset");
    expect(err.fix).toContain('Did you mean "fade"?');
  });

  it("throws ANIMIN_INVALID_CONFIG when neither preset nor effects is present", () => {
    let caught: unknown;
    try {
      compile({}, resolvePreset);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AniminError);
    expect((caught as AniminError).field).toBe("preset|effects");
  });

  it("effects win over preset (Rule A)", () => {
    const c = compile(
      {
        preset: "fade", direction: "top",
        effects: [{ name: "opacity", from: 0, to: 1 }],
      },
      resolvePreset,
    );
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 0, easing: SMOOTH },
      { offset: 1, opacity: 1 },
    ]);
  });
});

describe("WAAPI-vs-declarative equivalence", () => {
  it("one shared representation: the CSS text renders the same keyframes", () => {
    const c = compile({ preset: "fade", direction: "top" }, resolvePreset);
    expect(c.cssText.startsWith(`@keyframes ${c.name}{`)).toBe(true);
    // Every literal in the keyframes appears in the rule (the from-stop
    // values appear inside var() fallbacks — same motion, same data).
    for (const kf of c.keyframes) {
      for (const [k, v] of Object.entries(kf)) {
        if (k === "offset") continue;
        expect(c.cssText).toContain(String(v).split("(")[0]);
      }
    }
    // Same config, both spellings of the same fields → identical rule.
    const again = compile(
      { preset: "fade", direction: "top", duration: 600, easing: "smooth" },
      resolvePreset,
    );
    expect(again.cssText).toBe(c.cssText);
    expect(again.name).toBe(c.name);
  });
});

describe("cache collisions", () => {
  it("appends -2 on a hash collision and warns once, not per compile", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const timing = {
        duration: 600,
        delay: 0,
        easing: SMOOTH,
        iterations: 1,
        direction: "normal",
        fill: "both",
      } as const;
      const keyframes = [
        { offset: 0, opacity: 0, easing: SMOOTH },
        { offset: 1, opacity: 1 },
      ];
      const base = keyframeName(keyframes, timing);
      // Stage a collision: the cache already holds `base` for a
      // different keyframe set.
      __compileCache.set(base, {
        compiled: {
          name: base,
          keyframes: [],
          timing: { ...timing },
          variables: {},
          cssText: "",
        },
        canonical: "not-the-real-canonical-json",
      });
      const a = compile(
        { effects: [{ name: "opacity", from: 0, to: 1 }] },
        resolvePreset,
      );
      expect(a.name).toBe(`${base}-2`);
      expect(a.keyframes).toEqual(keyframes);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain("collision");
      // A second compile returns the cached -2 object, no second warning.
      const b = compile(
        { effects: [{ name: "opacity", from: 0, to: 1 }] },
        resolvePreset,
      );
      expect(b).toBe(a);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("per-keyframe easing (§4.3, #94)", () => {
  it("attaches the resolved easing to every keyframe but the last", () => {
    const c = compile({ preset: "zoom" }, resolvePreset);
    expect(c.keyframes).toHaveLength(3);
    expect(c.keyframes[0].easing).toBe(SMOOTH);
    expect(c.keyframes[1].easing).toBe(SMOOTH);
    expect(c.keyframes[2].easing).toBeUndefined();
    // timing still carries the resolved easing — it is the source the
    // keyframes are stamped from, and the variables still expose it.
    expect(c.timing.easing).toBe(SMOOTH);
    expect(c.variables["--an-easing"]).toBe(SMOOTH);
  });

  it("a single-segment animation carries the easing on its only segment", () => {
    const c = compile({ preset: "fade", direction: "top" }, resolvePreset);
    expect(c.keyframes[0].easing).toBe(SMOOTH);
    expect(c.keyframes[1].easing).toBeUndefined();
  });

  it("a custom easing rides the keyframes too", () => {
    const c = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], easing: "linear" },
      resolvePreset,
    );
    expect(c.keyframes[0].easing).toBe("linear");
    expect(c.keyframes[1].easing).toBeUndefined();
    expect(c.timing.easing).toBe("linear");
  });

  it("cssText carries one timing function per segment, with the --an-easing retune knob", () => {
    const c = compile({ preset: "zoom" }, resolvePreset);
    const fns = c.cssText.split("animation-timing-function").length - 1;
    expect(fns).toBe(2);
    expect(c.cssText).toContain(
      "animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))",
    );
    // The last stop has no following segment, so no function there.
    const last = c.cssText.slice(c.cssText.indexOf("100%{"));
    expect(last).not.toContain("animation-timing-function");
  });
});
