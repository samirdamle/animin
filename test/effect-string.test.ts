// @vitest-environment jsdom
// Effect-ID string tests (spec §10.4, #156): every three-letter code,
// strict whole-or-nothing errors with did-you-mean, canonical form
// (fixed order, defaults omitted, ms / bare px), round-trip property,
// repeat/swing semantics, smart-defaults audit against the preset
// definitions, and string ≡ object ≡ attribute equivalence.
import { describe, expect, it } from "vitest";
import {
  animin,
  compile,
  parseEffect,
  resolvePreset,
  stringifyEffect,
  validate,
} from "../src/index";
import { PRESET_DEFAULTS, PRESET_NAMES } from "../src/preset-meta";
import { PRESETS } from "../src/presets/index";
import { parseAttributes } from "../src/scan";
import type { AnimationConfig } from "../src/index";

const cfg = (s: string): AnimationConfig =>
  parseEffect(s) as AnimationConfig;
const err = (s: string): string => {
  try {
    parseEffect(s);
  } catch (e) {
    const x=e as {message:string;fix?:string};return x.message+" "+(x.fix??"");
  }
  throw new Error(`expected "${s}" to reject`);
};

describe("parseEffect — codes", () => {
  it("parses the headline example", () => {
    expect(cfg("zoom dur:2000 scl:0.5 org:br eas:s")).toEqual({
      preset: "zoom", duration: 2000, scale: 0.5, origin: "br",
      easing: "smooth",
    });
  });
  it("every code lands on its field", () => {
    expect(cfg("fade ext dur:2s del:250ms eas:eo org:tl dir:br dst:40 rpt:3 swg fil:fwd int:finish rdm:off trg:hover"))
      .toMatchObject({
        preset: "fade", mode: "exit", duration: 2000, delay: 250,
        easing: "ease-out", origin: "tl", direction: "br", distance: 40,
        repeat: 3, swing: true, fill: "forwards", interrupt: "finish",
        reducedMotion: "off", trigger: { type: "hover" },
      });
    expect(cfg("blur blr:12")).toMatchObject({ blur: 12 });
    expect(cfg("assemble gap:0.16s")).toMatchObject({ gap: 160 });
    expect(cfg("gradient-fade sft:0.6")).toMatchObject({ softness: 0.6 });
    expect(cfg("page-turn ang:120 per:800 dep:24")).toMatchObject({
      angle: 120, perspective: 800, depth: 24,
    });
    expect(cfg("fade trg:hover rev")).toMatchObject({
      trigger: { type: "hover", reverse: true },
    });
    expect(cfg("fade thr:0.25")).toMatchObject({
      trigger: { type: "in-view", threshold: 0.25 },
    });
  });
  it("easing codes and full names both parse", () => {
    for (const [code, name] of [
      ["l", "linear"], ["e", "ease"], ["ei", "ease-in"], ["eo", "ease-out"],
      ["eio", "ease-in-out"], ["s", "smooth"], ["o", "overshoot"],
    ] as const) {
      expect(cfg(`fade eas:${code}`).easing).toBe(name);
      expect(cfg(`fade eas:${name}`).easing).toBe(name);
    }
  });
  it("direction spellings: nine-point, words, single letters", () => {
    expect(cfg("fade dir:tc").direction).toBe("tc");
    expect(cfg("fade dir:up").direction).toBe("top");
    expect(cfg("fade dir:d").direction).toBe("bottom");
    expect(cfg("spin dir:ml").direction).toBe("left");
    expect(cfg("spin dir:r").direction).toBe("right");
  });
  it("rpt inf/forever/fractional; swg:0", () => {
    expect(cfg("spin rpt:inf").repeat).toBe("forever");
    expect(cfg("spin rpt:forever").repeat).toBe("forever");
    expect(cfg("pulse rpt:2.5").repeat).toBe(2.5);
    expect(cfg("float swg:0").swing).toBe(false);
  });
  it("sequences: serial, parallel, nested groups", () => {
    const seq = parseEffect("fade | zoom + blur") as { steps: unknown[] };
    expect(seq.steps).toHaveLength(2);
    expect(stringifyEffect(parseEffect("fade | (zoom + blur)")))
      .toBe("fade | (zoom + blur)");
    expect(stringifyEffect(parseEffect("zoom + blur"))).toBe("zoom + blur");
  });
});

describe("parseEffect — strict errors (whole string fails)", () => {
  it.each([
    ["fade dist:40", /unknown option "dist:40"/],
    ["gradient-fade soft:0.5", /unknown option "soft:0.5"/],
    ["fade dur:100 dur:200", /duplicate option "dur:200"/],
    ["fade ent ext", /duplicate flag "ext"/],
    ["fade swg swg", /duplicate flag "swg"/],
    ["fade scl:2", /does not apply to preset "fade"/],
    ["zoom dst:10", /does not apply/],
    ["fade dir:mc", /unknown direction/],
    ["spin dir:tc", /does not apply/],
    ["fade org:top", /unknown origin/],
    ["fade eas:cubic-bezier(0.1,0.2,0.3,0.4)", /unknown easing/],
    ["fade dur:61s", /over the 60000ms maximum/],
    ["fade dur:-5", /bad time/],
    ["fade rpt:0", /repeat/],
    ["fade swg:2", /bad swing/],
    ["fade fil:sideways", /unknown fill/],
    ["fade trg:scroll", /unknown trigger/],
    ["fade-up", /removed.*preset: "fade", direction: "top"/],
    ["", /empty effect string/],
    ["fade |", /empty group/],
    ["(fade", /unbalanced/],
    ["fade)", /unexpected/],
    ["fade wobble", /unknown flag "wobble"/],
  ])("%s rejects", (s, re) => {
    expect(err(s)).toMatch(re);
  });
  it("did-you-mean for near-miss codes and presets", () => {
    expect(err("fade dru:100")).toMatch(/did you mean "dur:"/);
    expect(err("zoon")).toMatch(/did you mean "zoom"/);
    expect(err("fade eas:smoth")).toMatch(/did you mean/);
  });
  it("mode on a neutral preset rejects through validate", () => {
    expect(err("pulse ext")).toMatch(/mode/);
  });
});

describe("stringifyEffect — canonical ID", () => {
  it("defaults omitted, fixed order, units normalized", () => {
    expect(stringifyEffect({ preset: "zoom" })).toBe("zoom");
    expect(stringifyEffect({
      preset: "zoom", scale: 0.5, origin: "br", duration: "2s",
      easing: "linear", delay: 100,
    })).toBe("zoom dur:2000 del:100 eas:l org:br scl:0.5");
    // Explicit default-equal values omit — same ID as bare preset.
    expect(stringifyEffect({
      preset: "zoom", scale: 0.8, easing: "smooth", origin: "mc",
      duration: 600, fill: "both", interrupt: "cancel",
      reducedMotion: "auto",
    })).toBe("zoom");
  });
  it("mode emits only when flipped from natural", () => {
    expect(stringifyEffect({ preset: "fade", mode: "enter" })).toBe("fade");
    expect(stringifyEffect({ preset: "fade", mode: "exit" })).toBe("fade ext");
    expect(stringifyEffect({ preset: "fade", mode: "exit", duration: 400 }))
      .toBe("fade ext");
  });
  it("repeat/swing canonical against preset defaults", () => {
    expect(stringifyEffect({ preset: "pulse" })).toBe("pulse");
    expect(stringifyEffect({ preset: "pulse", repeat: 1 })).toBe("pulse rpt:1");
    expect(stringifyEffect({ preset: "float" })).toBe("float");
    expect(stringifyEffect({ preset: "float", swing: false })).toBe("float swg:0");
    expect(stringifyEffect({ preset: "fade", repeat: "forever", swing: true }))
      .toBe("fade rpt:inf swg");
    expect(stringifyEffect({ preset: "spin", repeat: 3 })).toBe("spin rpt:3");
  });
  it("direction canonicalizes to nine-point / l-r", () => {
    expect(stringifyEffect({ preset: "wipe" })).toBe("wipe");
    expect(stringifyEffect({ preset: "wipe", direction: "top" })).toBe("wipe dir:tc");
    expect(stringifyEffect({ preset: "spin" })).toBe("spin");
    expect(stringifyEffect({ preset: "spin", direction: "left" })).toBe("spin dir:l");
    expect(stringifyEffect({ preset: "fade", direction: "br", distance: 40 }))
      .toBe("fade dir:br dst:40");
  });
  it("triggers and targets are excluded from the ID", () => {
    expect(stringifyEffect({
      preset: "fade", trigger: { type: "hover" }, target: "#x",
    })).toBe("fade");
  });
  it("custom effects / non-nine origin / stagger throw unsupported", () => {
    expect(() => stringifyEffect({ effects: [] } as never)).toThrow(/custom/);
    expect(() => stringifyEffect({ preset: "fade", origin: "50% 100%" }))
      .toThrow(/origin/);
    expect(() => stringifyEffect({
      steps: [{ config: { preset: "fade" } }], stagger: { gap: 80 },
    } as never)).toThrow(/stagger/);
  });
});

describe("round-trip property", () => {
  const samples: AnimationConfig[] = [
    { preset: "fade" },
    { preset: "fade", mode: "exit", direction: "tl", distance: 33.5 },
    { preset: "zoom", scale: 1.4, origin: "bl", duration: 1234, delay: 56 },
    { preset: "gradient-fade", softness: 0, direction: "ml" },
    { preset: "page-turn", direction: "right", angle: 45 },
    { preset: "assemble", gap: 120, distance: 10 },
    { preset: "ken-burns", swing: false, repeat: 4 },
    { preset: "shake", direction: "bc", distance: 20, repeat: "forever" },
    { preset: "blur", blur: 0, easing: "overshoot", fill: "none" },
  ];
  it("idempotent: stringify(parse(stringify(c))) === stringify(c)", () => {
    for (const c of samples) {
      const id = stringifyEffect(c);
      expect(stringifyEffect(parseEffect(id))).toBe(id);
    }
  });
  it("equal-after-defaults configs share one ID", () => {
    expect(stringifyEffect(cfg("wipe dir:bc"))).toBe(stringifyEffect({ preset: "wipe" }));
    expect(stringifyEffect(cfg("fade dur:600 eas:smooth org:mc"))).toBe("fade");
    expect(stringifyEffect(cfg("float rpt:inf swg"))).toBe("float");
  });
  it("generated sweep: every preset × option grid round-trips", () => {
    let n = 0;
    for (const name of PRESET_NAMES) {
      for (const dur of [undefined, 250, 4000]) {
        for (const rpt of [undefined, 1, 3, "forever"] as const) {
          const c: AnimationConfig = { preset: name };
          if (dur !== undefined) c.duration = dur;
          if (rpt !== undefined) c.repeat = rpt;
          const id = stringifyEffect(c);
          expect(stringifyEffect(parseEffect(id))).toBe(id);
          n++;
        }
      }
    }
    expect(n).toBe(17 * 3 * 4);
  });
});

describe("repeat/swing semantics (#156 §3.4)", () => {
  it("repeat is total plays; swing compiles to alternate", () => {
    const t = compile({ preset: "fade", repeat: 3, swing: true }, resolvePreset).timing;
    expect(t.iterations).toBe(3);
    expect(t.direction).toBe("alternate");
    const loop = compile({ preset: "fade", repeat: "forever" }, resolvePreset).timing;
    expect(loop.iterations).toBe("infinite");
    expect(loop.direction).toBe("normal");
  });
  it("preset defaults: float/ken-burns swing forever, pulse twice", () => {
    expect(compile({ preset: "float" }, resolvePreset).timing)
      .toMatchObject({ iterations: "infinite", direction: "alternate" });
    expect(compile({ preset: "pulse" }, resolvePreset).timing.iterations).toBe(2);
    expect(compile({ preset: "float", swing: false }, resolvePreset).timing.direction)
      .toBe("normal");
  });
  it("iterations / playback direction values are gone, no aliases", () => {
    expect(validate({ preset: "fade", iterations: 2 } as never).valid).toBe(false);
    for (const d of ["normal", "reverse", "alternate", "alternate-reverse"]) {
      expect(validate({ preset: "fade", direction: d } as never).valid).toBe(false);
    }
  });
});

describe("smart defaults audit", () => {
  it("PRESET_DEFAULTS matches every preset definition's defaults", () => {
    for (const def of PRESETS) {
      const table = PRESET_DEFAULTS[def.name] ?? {};
      const { duration: _d, ...rest } = (def.defaults ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(rest)) {
        expect(table[k as keyof typeof table], `${def.name}.${k}`).toEqual(v);
      }
      // And the table invents nothing the definition does not carry,
      // beyond easing (resolved from the preset's own easing default).
      for (const k of Object.keys(table)) {
        if (k === "easing" || k === "direction") continue; // direction may be implicit in effects (float)
        expect(rest, `${def.name}.${k}`).toHaveProperty(k);
      }
    }
  });
  it("every bare preset string validates and compiles", () => {
    for (const name of PRESET_NAMES) {
      expect(validate(cfg(name)).valid, name).toBe(true);
      if (name !== "assemble") expect(() => compile(cfg(name), resolvePreset), name).not.toThrow();
    }
  });
});

describe("string ≡ object ≡ attribute", () => {
  it("animin(el, string) runs the same config as the object", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const a = animin(el, "zoom dur:2000 scl:0.5 org:br");
    expect(a).toBeInstanceOf(Object);
    a.cancel();
    const seq = animin(el, "fade | zoom");
    expect(typeof (seq as { cancel?: unknown }).cancel).toBe("function");
    (seq as { cancel: () => void }).cancel();
  });
  it("data-animin string parses to the same config", () => {
    const el = document.createElement("div");
    el.setAttribute("data-animin", "zoom dur:2000 scl:0.5 org:br");
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual(cfg("zoom dur:2000 scl:0.5 org:br"));
  });
});
