// @vitest-environment jsdom
// Shake direction tests (spec §8.3, §10.2, §10.4, §12; #115).
//
// Pins: the four-direction keyframe matrix (left/right horizontal,
// top/bottom vertical, same amplitudes/sign order), unspecified =
// pre-#115 horizontal output byte-identical (name + cssText),
// JS/attribute/string equivalence, invalid direction rejection,
// Rule M mode rejected by validate (#120); compile alone unchanged, timing direction still
// works, and reduced-motion degradation unchanged.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCompileCache,
  compile,
  resolvePreset,
  scan,
  validate,
} from "../src/index";
import { parseAttributes, parseSequenceString } from "../src/scan";
import type { AnimationConfig } from "../src/index";
import "../src/presets/index";
import { installWaapi, resetWaapi } from "./waapi";

const AMPLITUDES = [0, -8, 8, -6, 6, 0];
const HORIZONTAL = AMPLITUDES.map((x) => `translate(${x}px, 0px)`);
const VERTICAL = AMPLITUDES.map((y) => `translate(0px, ${y}px)`);
const OFFSETS = [0, 0.2, 0.4, 0.6, 0.8, 1];

function html(s: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = s;
  const el = wrap.firstElementChild!;
  document.body.appendChild(el);
  return el;
}

function setReducedMotion(on: boolean): void {
  const stub = vi.fn((query: string) => ({
    matches: on && query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
  vi.stubGlobal("matchMedia", stub);
  (window as unknown as Record<string, unknown>).matchMedia = stub;
}

beforeEach(() => {
  clearCompileCache();
  resetWaapi();
  installWaapi();
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shake direction matrix (§8.3, #115)", () => {
  it.each([
    ["left", HORIZONTAL],
    ["right", HORIZONTAL],
    ["top", VERTICAL],
    ["bottom", VERTICAL],
  ])("direction %s shakes on the exact axis/keyframes", (direction, transforms) => {
    const c = compile(
      { preset: "shake", direction } as AnimationConfig,
      resolvePreset,
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual(transforms);
    expect(c.keyframes.map((k) => k.offset)).toEqual(OFFSETS);
    expect(c.timing.duration).toBe(500);
    expect(c.timing.direction).toBe("normal");
  });

  it("unspecified is byte-identical to the pre-#115 horizontal output", () => {
    const c = compile({ preset: "shake" }, resolvePreset);
    // Name + cssText captured from develop 65703d2 before #115.
    expect(c.name).toBe("an-fc2906");
    expect(c.cssText).toBe(
      "@keyframes an-fc2906{0%{transform:translate(var(--an-x, 0px), var(--an-y, 0px));animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}20%{transform:translate(-8px, 0px);animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}40%{transform:translate(8px, 0px);animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}60%{transform:translate(-6px, 0px);animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}80%{transform:translate(6px, 0px);animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}100%{transform:translate(0px, 0px)}}",
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual(HORIZONTAL);
  });

  it("explicit left/right compile identically to unspecified", () => {
    const base = compile({ preset: "shake" }, resolvePreset);
    for (const direction of ["left", "right"]) {
      const c = compile(
        { preset: "shake", direction } as AnimationConfig,
        resolvePreset,
      );
      expect(c.name).toBe(base.name);
      expect(c.keyframes).toEqual(base.keyframes);
      expect(c.cssText).toBe(base.cssText);
    }
  });

  it("top and bottom compile identically to each other, not to horizontal", () => {
    const top = compile(
      { preset: "shake", direction: "top" } as AnimationConfig,
      resolvePreset,
    );
    const bottom = compile(
      { preset: "shake", direction: "bottom" } as AnimationConfig,
      resolvePreset,
    );
    const base = compile({ preset: "shake" }, resolvePreset);
    expect(top.name).toBe(bottom.name);
    expect(top.keyframes).toEqual(bottom.keyframes);
    expect(top.name).not.toBe(base.name);
    expect(top.cssText).toContain("translate(0px, -8px)");
    expect(top.cssText).not.toContain("translate(-8px, 0px)");
  });

  it("compile alone ignores mode (validate rejects, #120), axis still applies", () => {
    for (const mode of ["enter", "exit"] as const) {
      const c = compile(
        { preset: "shake", direction: "top", mode } as AnimationConfig,
        resolvePreset,
      );
      expect(c.keyframes.map((k) => k.transform)).toEqual(VERTICAL);
      expect(c.timing.duration).toBe(500);
    }
  });

  it("swing still works and keeps the horizontal axis (#156)", () => {
    const c = compile({ preset: "shake", swing: true, repeat: 2 }, resolvePreset);
    expect(c.timing.direction).toBe("alternate");
    expect(c.keyframes.map((k) => k.transform)).toEqual(HORIZONTAL);
  });
});

describe("shake validation (§3.4)", () => {
  it.each(["top", "bottom", "left", "right"])(
    "direction %s validates",
    (direction) => {
      expect(
        validate({ preset: "shake", direction } as AnimationConfig).valid,
      ).toBe(true);
    },
  );

  it.each(["up", "down", "diagonal", 42, null])(
    "direction %s is rejected with field/expected/fix",
    (direction) => {
      const r = validate({ preset: "shake", direction } as AnimationConfig);
      expect(r.valid).toBe(false);
      const err = r.errors.find((e) => e.field === "direction");
      expect(err).toBeDefined();
      expect(err?.received).toBe(direction);
      expect(err?.expected).toContain("travel direction");
      expect(err?.fix).toBeTruthy();
    },
  );

  it("playback direction values are removed (#156)", () => {
    expect(validate({ preset: "shake", direction: "alternate" } as never).valid).toBe(false);
    expect(validate({ preset: "shake", swing: true }).valid).toBe(true);
  });
});

describe("shake declarative equivalence (§10.2)", () => {
  it.each([
    ["top", VERTICAL],
    ["bottom", VERTICAL],
    ["left", HORIZONTAL],
    ["right", HORIZONTAL],
  ])("data-animin-direction=%s compiles identically to JS", (direction, transforms) => {
    const el = html(
      `<div data-animin="shake" data-animin-direction="${direction}"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    const a = compile(parsed.config, resolvePreset);
    const b = compile(
      { preset: "shake", direction } as AnimationConfig,
      resolvePreset,
    );
    expect(a.name).toBe(b.name);
    expect(a.keyframes).toEqual(b.keyframes);
    expect(a.keyframes.map((k) => k.transform)).toEqual(transforms);
  });

  it("scan() wires a vertical shake into the stylesheet", () => {
    const el = html(
      '<div data-animin="shake" data-animin-direction="top"></div>',
    );
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
    const sheet =
      document.querySelector("style[data-animin]")?.textContent ?? "";
    expect(sheet).toContain("translate(0px, -8px)");
    expect(sheet).not.toContain("translate(-8px, 0px)");
  });

  it("scan() rejects an invalid direction with a warning, leaving it unwired", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = html(
      '<div data-animin="shake" data-animin-direction="diagonal"></div>',
    );
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    expect(warn.mock.calls.flat().join(" ")).toContain("direction");
    warn.mockRestore();
  });
});

describe("shake sequence string (§10.4)", () => {
  it.each([
    ["u", "top", VERTICAL],
    ["d", "bottom", VERTICAL],
    ["l", "left", HORIZONTAL],
    ["r", "right", HORIZONTAL],
    ["up", "top", VERTICAL],
    ["down", "bottom", VERTICAL],
  ])("shake dir:%s compiles identically to JS direction %s", (code, direction, transforms) => {
    const parsed = parseSequenceString(`shake dir:${code}`);
    expect(parsed.error).toBeUndefined();
    const step = parsed.config!.steps[0].config as AnimationConfig;
    expect(step).toMatchObject({ preset: "shake", direction });
    const a = compile(step, resolvePreset);
    const b = compile(
      { preset: "shake", direction } as AnimationConfig,
      resolvePreset,
    );
    expect(a.name).toBe(b.name);
    expect(a.keyframes).toEqual(b.keyframes);
    expect(a.keyframes.map((k) => k.transform)).toEqual(transforms);
  });

  it.each(["shake dir:x", "shake dir:u dir:d", "shake dir:"])(
    "rejects whole string: %s",
    (value) => {
      const parsed = parseSequenceString(value);
      expect(parsed.config).toBeUndefined();
      expect(parsed.error).toBeTruthy();
    },
  );

  it("composes in parallel/series groups", () => {
    const parsed = parseSequenceString("(shake dir:u + fade) | shake dir:l");
    expect(parsed.error).toBeUndefined();
    expect(parsed.config!.steps).toHaveLength(2);
  });
});

describe("shake reduced motion (§12)", () => {
  it.each(["left", "top"])(
    "direction %s degrades unchanged: no transform, capped duration",
    (direction) => {
      setReducedMotion(true);
      const c = compile(
        { preset: "shake", direction } as AnimationConfig,
        resolvePreset,
      );
      expect(c.timing.duration).toBe(200);
      expect(c.timing.iterations).toBe(1);
      for (const kf of c.keyframes) {
        expect(kf.transform).toBeUndefined();
      }
      expect(c.cssText).not.toContain("translate");
    },
  );
});
