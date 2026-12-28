// @vitest-environment jsdom
// Spin + bounce direction tests (spec §8.3, §8.4, §10.2, §10.4,
// §12; #116).
//
// Pins: spin right = clockwise 0→360 / left = anticlockwise
// 0→-360, top/bottom rejected with the exact fix; bounce toward
// top (default) / bottom / left / right; unspecified output
// byte-identical to pre-#116 for both; JS/attribute/string
// equivalence; Rule M ignored; timing direction still works;
// reduced-motion degradation unchanged.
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

const CLOCKWISE = ["rotate(0deg)", "rotate(360deg)"];
const ANTICLOCKWISE = ["rotate(0deg)", "rotate(-360deg)"];
const BOUNCE: Record<string, string[]> = {
  top: ["translate(0px, 0px)", "translate(0px, -12px)", "translate(0px, 0px)"],
  bottom: [
    "translate(0px, 0px)",
    "translate(0px, 12px)",
    "translate(0px, 0px)",
  ],
  left: ["translate(0px, 0px)", "translate(-12px, 0px)", "translate(0px, 0px)"],
  right: ["translate(0px, 0px)", "translate(12px, 0px)", "translate(0px, 0px)"],
};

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

describe("spin direction (§8.4, #116)", () => {
  it.each([
    ["right", CLOCKWISE],
    ["left", ANTICLOCKWISE],
  ])("direction %s spins on the exact keyframes", (direction, transforms) => {
    const c = compile(
      { preset: "spin", direction } as AnimationConfig,
      resolvePreset,
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual(transforms);
    expect(c.keyframes.map((k) => k.offset)).toEqual([0, 1]);
    expect(c.timing.duration).toBe(2000);
    expect(c.timing.easing).toBe("linear");
    expect(c.timing.iterations).toBe("infinite");
    expect(c.timing.direction).toBe("normal");
  });

  it("unspecified is byte-identical to the pre-#116 clockwise output", () => {
    const c = compile({ preset: "spin" }, resolvePreset);
    // Name + cssText captured from develop adf9545 before #116.
    expect(c.name).toBe("an-d82091");
    expect(c.cssText).toBe(
      "@keyframes an-d82091{0%{transform:rotate(var(--an-rotate, 0deg));animation-timing-function:var(--an-easing,linear)}100%{transform:rotate(360deg)}}",
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual(CLOCKWISE);
  });

  it("explicit right compiles identically to unspecified; left differs", () => {
    const base = compile({ preset: "spin" }, resolvePreset);
    const right = compile(
      { preset: "spin", direction: "right" } as AnimationConfig,
      resolvePreset,
    );
    const left = compile(
      { preset: "spin", direction: "left" } as AnimationConfig,
      resolvePreset,
    );
    expect(right.name).toBe(base.name);
    expect(right.keyframes).toEqual(base.keyframes);
    expect(right.cssText).toBe(base.cssText);
    expect(left.name).not.toBe(base.name);
    expect(left.cssText).toContain("rotate(-360deg)");
    expect(left.cssText).not.toContain("rotate(360deg)");
  });

  it("compile alone ignores mode (validate rejects, #120), sign still applies", () => {
    for (const mode of ["enter", "exit"] as const) {
      const c = compile(
        { preset: "spin", direction: "left", mode } as AnimationConfig,
        resolvePreset,
      );
      expect(c.keyframes.map((k) => k.transform)).toEqual(ANTICLOCKWISE);
      expect(c.timing.duration).toBe(2000);
    }
  });

  it("swing still works and keeps clockwise (#156)", () => {
    const c = compile(
      { preset: "spin", swing: true },
      resolvePreset,
    );
    expect(c.timing.direction).toBe("alternate");
    expect(c.keyframes.map((k) => k.transform)).toEqual(CLOCKWISE);
  });
});

describe("spin validation (§3.4)", () => {
  it.each(["left", "right"])("direction %s validates", (direction) => {
    expect(
      validate({ preset: "spin", direction } as AnimationConfig).valid,
    ).toBe(true);
  });

  it.each(["top", "bottom", "up", "down", "clockwise", "anticlockwise"])(
    "direction %s is rejected with the exact fix",
    (direction) => {
      const r = validate({ preset: "spin", direction } as AnimationConfig);
      expect(r.valid).toBe(false);
      const err = r.errors.find((e) => e.field === "direction");
      expect(err).toBeDefined();
      expect(err?.received).toBe(direction);
      expect(err?.fix).toBe('Use direction: "left" or "right".');
    },
  );

  it.each([42, null])("direction %s is rejected", (direction) => {
    const r = validate({ preset: "spin", direction } as AnimationConfig);
    expect(r.valid).toBe(false);
    expect(r.errors.find((e) => e.field === "direction")).toBeDefined();
  });

  it("playback direction values are removed (#156)", () => {
    expect(validate({ preset: "spin", direction: "alternate" } as never).valid).toBe(false);
    expect(validate({ preset: "spin", swing: true }).valid).toBe(true);
  });
});

describe("bounce direction (§8.3, #116)", () => {
  it.each(Object.entries(BOUNCE))(
    "direction %s bounces on the exact axis/keyframes",
    (direction, transforms) => {
      const c = compile(
        { preset: "bounce", direction } as AnimationConfig,
        resolvePreset,
      );
      expect(c.keyframes.map((k) => k.transform)).toEqual(transforms);
      expect(c.keyframes.map((k) => k.offset)).toEqual([0, 0.5, 1]);
      expect(c.timing.duration).toBe(500);
      expect(c.timing.direction).toBe("normal");
    },
  );

  it("unspecified is byte-identical to the pre-#116 up output", () => {
    const c = compile({ preset: "bounce" }, resolvePreset);
    // Name + cssText captured from develop adf9545 before #116.
    expect(c.name).toBe("an-45ec7c");
    expect(c.cssText).toBe(
      "@keyframes an-45ec7c{0%{transform:translate(var(--an-x, 0px), var(--an-y, 0px));animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}50%{transform:translate(0px, -12px);animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}100%{transform:translate(0px, 0px)}}",
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual(BOUNCE.top);
  });

  it("explicit top compiles identically to unspecified; others differ", () => {
    const base = compile({ preset: "bounce" }, resolvePreset);
    const top = compile(
      { preset: "bounce", direction: "top" } as AnimationConfig,
      resolvePreset,
    );
    expect(top.name).toBe(base.name);
    expect(top.keyframes).toEqual(base.keyframes);
    expect(top.cssText).toBe(base.cssText);
    for (const direction of ["bottom", "left", "right"]) {
      const c = compile(
        { preset: "bounce", direction } as AnimationConfig,
        resolvePreset,
      );
      expect(c.name).not.toBe(base.name);
    }
  });

  it("compile alone ignores mode (validate rejects, #120), axis still applies", () => {
    for (const mode of ["enter", "exit"] as const) {
      const c = compile(
        { preset: "bounce", direction: "right", mode } as AnimationConfig,
        resolvePreset,
      );
      expect(c.keyframes.map((k) => k.transform)).toEqual(BOUNCE.right);
      expect(c.timing.duration).toBe(500);
    }
  });

  it("swing still works and keeps the up bounce (#156)", () => {
    const c = compile(
      { preset: "bounce", swing: true, repeat: 2 },
      resolvePreset,
    );
    expect(c.timing.direction).toBe("alternate");
    expect(c.keyframes.map((k) => k.transform)).toEqual(BOUNCE.top);
  });
});

describe("bounce validation (§3.4)", () => {
  it.each(["top", "bottom", "left", "right"])(
    "direction %s validates",
    (direction) => {
      expect(
        validate({ preset: "bounce", direction } as AnimationConfig).valid,
      ).toBe(true);
    },
  );

  it.each(["up", "down", "diagonal", 42, null])(
    "direction %s is rejected with field/expected/fix",
    (direction) => {
      const r = validate({ preset: "bounce", direction } as AnimationConfig);
      expect(r.valid).toBe(false);
      const err = r.errors.find((e) => e.field === "direction");
      expect(err).toBeDefined();
      expect(err?.received).toBe(direction);
      expect(err?.expected).toContain("travel direction");
      expect(err?.fix).toBeTruthy();
    },
  );
});

describe("spin/bounce declarative equivalence (§10.2)", () => {
  it.each([
    ["spin", "left", ANTICLOCKWISE],
    ["spin", "right", CLOCKWISE],
    ["bounce", "top", BOUNCE.top],
    ["bounce", "bottom", BOUNCE.bottom],
    ["bounce", "left", BOUNCE.left],
    ["bounce", "right", BOUNCE.right],
  ])(
    "%s data-animin-direction=%s compiles identically to JS",
    (preset, direction, transforms) => {
      const el = html(
        `<div data-animin="${preset}" data-animin-direction="${direction}"></div>`,
      );
      const parsed = parseAttributes(el);
      expect(parsed.errors).toEqual([]);
      const a = compile(parsed.config, resolvePreset);
      const b = compile(
        { preset, direction } as AnimationConfig,
        resolvePreset,
      );
      expect(a.name).toBe(b.name);
      expect(a.keyframes).toEqual(b.keyframes);
      expect(a.keyframes.map((k) => k.transform)).toEqual(transforms);
    },
  );

  it("scan() wires an anticlockwise spin into the stylesheet", () => {
    const el = html(
      '<div data-animin="spin" data-animin-direction="left"></div>',
    );
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
    const sheet =
      document.querySelector("style[data-animin]")?.textContent ?? "";
    expect(sheet).toContain("rotate(-360deg)");
  });

  it("scan() rejects spin direction=top with a warning, leaving it unwired", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = html(
      '<div data-animin="spin" data-animin-direction="top"></div>',
    );
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    expect(warn.mock.calls.flat().join(" ")).toContain("direction");
    warn.mockRestore();
  });
});

describe("spin/bounce sequence string (§10.4)", () => {
  it.each([
    ["spin", "l", "left", ANTICLOCKWISE],
    ["spin", "r", "right", CLOCKWISE],
    ["bounce", "u", "top", BOUNCE.top],
    ["bounce", "d", "bottom", BOUNCE.bottom],
    ["bounce", "l", "left", BOUNCE.left],
    ["bounce", "r", "right", BOUNCE.right],
    ["bounce", "up", "top", BOUNCE.top],
    ["bounce", "down", "bottom", BOUNCE.bottom],
  ])(
    "%s dir:%s compiles identically to JS direction %s",
    (preset, code, direction, transforms) => {
      const parsed = parseSequenceString(`${preset} dir:${code}`);
      expect(parsed.error).toBeUndefined();
      const step = parsed.config!.steps[0].config as AnimationConfig;
      expect(step).toMatchObject({ preset, direction });
      const a = compile(step, resolvePreset);
      const b = compile(
        { preset, direction } as AnimationConfig,
        resolvePreset,
      );
      expect(a.name).toBe(b.name);
      expect(a.keyframes).toEqual(b.keyframes);
      expect(a.keyframes.map((k) => k.transform)).toEqual(transforms);
    },
  );

  it.each([
    "spin dir:u",
    "spin dir:d",
    "spin dir:up",
    "spin dir:x",
    "spin dir:l dir:r",
    "bounce dir:x",
    "bounce dir:",
  ])("rejects whole string: %s", (value) => {
    const parsed = parseSequenceString(value);
    expect(parsed.config).toBeUndefined();
    expect(parsed.error).toBeTruthy();
  });

  it("composes in parallel/series groups", () => {
    const parsed = parseSequenceString("(spin dir:l + bounce dir:d) | fade");
    expect(parsed.error).toBeUndefined();
    expect(parsed.config!.steps).toHaveLength(2);
  });
});

describe("spin/bounce reduced motion (§12)", () => {
  it.each([
    ["spin", "left"],
    ["spin", "right"],
    ["bounce", "bottom"],
    ["bounce", "left"],
  ])(
    "%s direction %s degrades unchanged: no transform, capped duration",
    (preset, direction) => {
      setReducedMotion(true);
      const c = compile(
        { preset, direction } as AnimationConfig,
        resolvePreset,
      );
      expect(c.timing.duration).toBe(200);
      expect(c.timing.iterations).toBe(1);
      for (const kf of c.keyframes) {
        expect(kf.transform).toBeUndefined();
      }
      expect(c.cssText).not.toContain("rotate");
      expect(c.cssText).not.toContain("translate");
    },
  );
});
