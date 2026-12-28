// @vitest-environment jsdom
// #150: 27 → 17 core presets. Equivalence: every removed preset's
// replacement config compiles to the old motion (spec-derived
// keyframes below, captured from the pre-#150 definitions).
// Adversarial: removed names fail on every surface with the exact
// replacement; distance without direction rejects.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  animin,
  clearCompileCache,
  compile,
  preset,
  resolvePreset,
  scan,
  validate,
} from "../src/index";
import { PRESET_META, PRESET_NAMES, REMOVED_PRESETS } from "../src/preset-meta";
import { parseAttributes, parseSequenceString } from "../src/scan";
import { PRESETS } from "../src/presets/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const REMOVED = [
  "fade-up", "fade-down", "fade-left", "fade-right", "fade-out",
  "rise-out", "slide-out", "zoom-out", "blur-out", "wipe-out",
  "zoom-in", "blur-in", "wipe-in",
];

beforeEach(() => {
  clearCompileCache();
  resetWaapi();
  installWaapi();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

describe("catalogue (#150)", () => {
  it("exactly 17 core presets, no removed name anywhere", () => {
    expect(PRESETS.map((p) => p.name)).toEqual([
      "fade", "zoom", "blur", "wipe", "gradient-fade", "page-turn",
      "pulse", "shake", "bounce", "wiggle", "heartbeat",
      "float", "spin", "marquee", "ken-burns", "draw-in", "assemble",
    ]);
    for (const name of REMOVED) {
      expect(PRESET_NAMES).not.toContain(name);
      expect(PRESET_META[name]).toBeUndefined();
      expect(resolvePreset(name)).toBeUndefined();
    }
  });
});

describe("equivalence: replacements compile to the old motion", () => {
  it("directional fade Enter, all four travel directions (old fade-*)", () => {
    const cases = [
      ["top", "translate(0px, 24px)"],
      ["bottom", "translate(0px, -24px)"],
      ["left", "translate(24px, 0px)"],
      ["right", "translate(-24px, 0px)"],
    ] as const;
    for (const [direction, start] of cases) {
      const c = compile({ preset: "fade", direction }, resolvePreset);
      expect(c.keyframes[0], direction).toMatchObject({ opacity: 0, transform: start });
      expect(c.keyframes[1], direction).toMatchObject({
        opacity: 1,
        transform: "translate(0px, 0px)",
      });
      expect(c.timing.duration).toBe(600);
      expect(c.variables["--an-distance"]).toBe("24px");
    }
  });

  it("plain fade is pure opacity; Exit is old fade-out", () => {
    const enter = compile({ preset: "fade" }, resolvePreset);
    expect(enter.keyframes.map((k) => k.opacity)).toEqual([0, 1]);
    expect(enter.keyframes.every((k) => k.transform === undefined)).toBe(true);
    const exit = compile({ preset: "fade", mode: "exit" }, resolvePreset);
    expect(exit.keyframes.map((k) => k.opacity)).toEqual([1, 0]);
    expect(exit.timing.duration).toBe(400);
  });

  it("rise-out and slide-out replacements leave toward travel", () => {
    const rise = compile(
      { preset: "fade", mode: "exit", direction: "top" },
      resolvePreset,
    );
    expect(rise.keyframes[0]).toMatchObject({
      opacity: 1,
      transform: "translate(0px, 0px)",
    });
    expect(rise.keyframes[1]).toMatchObject({
      opacity: 0,
      transform: "translate(0px, -24px)",
    });
    for (const [direction, end] of [
      ["left", "translate(-64px, 0px)"],
      ["right", "translate(64px, 0px)"],
    ] as const) {
      const slide = compile(
        { preset: "fade", mode: "exit", direction, distance: 64 },
        resolvePreset,
      );
      expect(slide.keyframes[1], direction).toMatchObject({
        opacity: 0,
        transform: end,
      });
      expect(slide.timing.duration).toBe(400);
    }
  });

  it("zoom/blur/wipe Exit are the exact mirrors (old *-out)", () => {
    const zoom = compile({ preset: "zoom", mode: "exit" }, resolvePreset);
    expect(zoom.keyframes.map((k) => k.opacity)).toEqual([1, 1, 0]);
    expect(zoom.keyframes[1].transform).toBe("scale(0.8)");
    const blur = compile({ preset: "blur", mode: "exit" }, resolvePreset);
    expect(blur.keyframes.map((k) => k.opacity)).toEqual([1, 1, 0]);
    expect(blur.keyframes[1].filter).toContain("blur(8px)");
    const wipe = compile({ preset: "wipe", mode: "exit" }, resolvePreset);
    expect(wipe.keyframes[0].clipPath).toBe("inset(0)");
    expect(wipe.keyframes[1].clipPath).toBe("inset(0 0 100% 0)");
    for (const c of [zoom, blur, wipe]) expect(c.timing.duration).toBe(400);
  });

  it("CSS-length distance negates per travel direction, Enter and Exit", () => {
    const enter = compile(
      { preset: "fade", direction: "left", distance: "2em" },
      resolvePreset,
    );
    expect(enter.keyframes[0].transform).toBe("translate(2em, 0px)");
    const exit = compile(
      { preset: "fade", mode: "exit", direction: "left", distance: "2em" },
      resolvePreset,
    );
    expect(exit.keyframes[1].transform).toBe("translate(calc(-1 * 2em), 0px)");
  });
});

describe("removed names error with the exact replacement", () => {
  it("validate() names the replacement for every removed/renamed preset", () => {
    for (const name of REMOVED) {
      const { valid, errors } = validate({ preset: name });
      expect(valid, name).toBe(false);
      expect(errors[0].code, name).toBe("ANIMIN_UNKNOWN_PRESET");
      expect(errors[0].fix, name).toContain(REMOVED_PRESETS[name]);
    }
  });

  it("compile() and preset() name the replacement too", () => {
    expect(() => compile({ preset: "slide-out" }, resolvePreset)).toThrowError(
      /direction: "left", distance: 64/,
    );
    expect(() => preset("fade-up")).toThrowError(/direction: "top"/);
  });

  it("sequence string fails whole with the replacement", () => {
    const parsed = parseSequenceString("fade-up dur:1s");
    expect(parsed.config).toBeUndefined();
    expect(parsed.error).toContain('direction: "top"');
  });

  it("attribute surface rejects a removed name", () => {
    document.body.innerHTML = `<div data-animin="zoom-in"></div>`;
    const parsed = parseAttributes(document.body.firstElementChild!);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(String(parsed.errors[0])).toContain('preset: "zoom"');
  });

  it("removed .an-* classes wire nothing; new classes wire", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    document.body.innerHTML =
      `<div class="an-fade-up"></div><div class="an-zoom"></div>`;
    scan();
    const css =
      document.querySelector("style[data-animin]")?.textContent ?? "";
    expect(css).not.toContain(".an-fade-up");
    expect(css).toContain(".an-zoom");
    warn.mockRestore();
  });
});

describe("fade direction/distance validation", () => {
  it("distance without direction rejects (JS, attribute, string)", () => {
    const { valid, errors } = validate({ preset: "fade", distance: 32 });
    expect(valid).toBe(false);
    expect(errors[0].field).toBe("distance");
    expect(errors[0].fix).toContain("direction");
    document.body.innerHTML =
      `<div data-animin="fade" data-animin-distance="32"></div>`;
    expect(
      parseAttributes(document.body.firstElementChild!).errors.length,
    ).toBeGreaterThan(0);
    expect(parseSequenceString("fade dst:32").config).toBeUndefined();
  });

  it("timing direction does not satisfy distance", () => {
    expect(
      validate({ preset: "fade", direction: "alternate", distance: 32 }).valid,
    ).toBe(false);
  });

  it("directional fade validates and string dir:u compiles identically", () => {
    expect(
      validate({ preset: "fade", direction: "top", distance: 32 }).valid,
    ).toBe(true);
    const parsed = parseSequenceString("fade dir:u dst:32");
    expect(parsed.error).toBeUndefined();
    const leaf = (parsed.config as { steps: Array<{ config: never }> })
      .steps[0].config;
    expect(compile(leaf, resolvePreset).name).toBe(
      compile({ preset: "fade", direction: "top", distance: 32 }, resolvePreset)
        .name,
    );
  });
});

describe("assemble (#150)", () => {
  it("children get directional fade direction top", () => {
    document.body.innerHTML = `<div><span></span><span></span></div>`;
    animin(document.body.firstElementChild!, { preset: "assemble" });
    expect(animateCalls).toHaveLength(2);
    for (const call of animateCalls) {
      expect(call.keyframes[0]).toMatchObject({
        opacity: 0,
        transform: "translate(0px, 24px)",
      });
    }
  });
});
