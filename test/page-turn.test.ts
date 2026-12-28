// @vitest-environment jsdom
// Page-turn preset tests (spec §8.1, §10.2, §10.4, §12; #110).
//
// Pins: direction/mode matrix with exact transforms and hinge
// origins, Rule N override, invalid up/down with the exact fix,
// param validation boundaries, JS/attribute/string equivalence
// (identical keyframes/name/origin), adversarial string options
// (bad/duplicate/out-of-range/not-applicable), and reduced-motion
// fade degradation.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  animin,
  clearCompileCache,
  compile,
  resolvePreset,
  scan,
  validate,
} from "../src/index";
import { parseAttributes, parseSequenceString } from "../src/scan";
import type { AnimationConfig } from "../src/index";
import "../src/presets/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const tilt = (y: number, per = 1000, dep = 0) =>
  `perspective(${per}px) translate3d(0px, 0px, ${dep}px) rotateX(0deg) rotateY(${y}deg)`;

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

describe("page-turn direction/mode matrix (§8.1, Rule M)", () => {
  it("default is left hinge, natural in: -90 → 0, opacity by 1/3, 600ms", () => {
    const c = compile({ preset: "page-turn" }, resolvePreset);
    expect(c.origin).toBe("left center");
    expect(c.timing.duration).toBe(600);
    expect(c.keyframes.map((k) => k.offset)).toEqual([0, 1 / 3, 1]);
    expect(c.keyframes.map((k) => k.transform)).toEqual([
      tilt(-90),
      tilt(-60),
      tilt(0),
    ]);
    expect(c.keyframes.map((k) => k.opacity)).toEqual([0, 1, 1]);
  });

  it("left + out: 0 → -90, opacity 1 → 0 in the last third, 400ms", () => {
    const c = compile({ preset: "page-turn", mode: "exit" }, resolvePreset);
    expect(c.origin).toBe("left center");
    expect(c.timing.duration).toBe(400);
    expect(c.keyframes[1].offset).toBeCloseTo(2 / 3, 10);
    expect(c.keyframes.map((k) => k.transform)).toEqual([
      tilt(0),
      tilt(-60),
      tilt(-90),
    ]);
    expect(c.keyframes.map((k) => k.opacity)).toEqual([1, 1, 0]);
  });

  it("right hinge mirrors the sign and the origin, both modes", () => {
    const inn = compile(
      { preset: "page-turn", direction: "right" },
      resolvePreset,
    );
    expect(inn.origin).toBe("right center");
    expect(inn.keyframes.map((k) => k.transform)).toEqual([
      tilt(90),
      tilt(60),
      tilt(0),
    ]);
    const out = compile(
      { preset: "page-turn", direction: "right", mode: "exit" },
      resolvePreset,
    );
    expect(out.origin).toBe("right center");
    expect(out.timing.duration).toBe(400);
    expect(out.keyframes.map((k) => k.transform)).toEqual([
      tilt(0),
      tilt(60),
      tilt(90),
    ]);
    expect(out.keyframes.map((k) => k.opacity)).toEqual([1, 1, 0]);
  });

  it("explicit mode in equals the natural default compile", () => {
    const a = compile({ preset: "page-turn" }, resolvePreset);
    const b = compile({ preset: "page-turn", mode: "enter" }, resolvePreset);
    expect(b.name).toBe(a.name);
    expect(b.keyframes).toEqual(a.keyframes);
  });

  it("angle/perspective/depth params reach every stop proportionally", () => {
    const c = compile(
      {
        preset: "page-turn",
        direction: "right",
        angle: 45,
        perspective: 800,
        depth: -150,
      },
      resolvePreset,
    );
    expect(c.keyframes.map((k) => k.transform)).toEqual([
      tilt(45, 800, -150),
      tilt(30, 800, -100),
      tilt(0, 800, 0),
    ]);
  });

  it("explicit duration/easing win over defaults", () => {
    const c = compile(
      { preset: "page-turn", mode: "exit", duration: 800, easing: "linear" },
      resolvePreset,
    );
    expect(c.timing.duration).toBe(800);
    expect(c.keyframes[0].easing).toBe("linear");
  });
});

describe("page-turn origin (Rule N)", () => {
  it("explicit origin overrides the hinge in compile and playback", () => {
    const cfg: AnimationConfig = {
      preset: "page-turn",
      direction: "right",
      origin: "50% 0%",
    };
    const c = compile(cfg, resolvePreset);
    expect(c.origin).toBe("50% 0%");
    const el = html("<div></div>") as HTMLElement;
    animin(el, cfg);
    expect(el.style.getPropertyValue("transform-origin")).toBe("50% 0%");
  });

  it("playback applies the hinge origin without an explicit origin", () => {
    const el = html("<div></div>") as HTMLElement;
    animin(el, { preset: "page-turn", direction: "right", mode: "exit" });
    expect(el.style.getPropertyValue("transform-origin")).toBe(
      "right center",
    );
    expect(animateCalls.length).toBeGreaterThan(0);
  });

  it("cancel then replay with the other hinge keeps the new origin", () => {
    const el = html("<div></div>") as HTMLElement;
    const first = animin(el, { preset: "page-turn" });
    expect(el.style.getPropertyValue("transform-origin")).toBe("left center");
    first.cancel();
    animin(el, { preset: "page-turn", direction: "right" });
    expect(el.style.getPropertyValue("transform-origin")).toBe(
      "right center",
    );
    // A stale async cancel event from the first run must not restore
    // over the newer run's hinge (real-browser race, #110).
    first.dispatchEvent(new Event("cancel"));
    expect(el.style.getPropertyValue("transform-origin")).toBe(
      "right center",
    );
  });

  it("left and right compiles differ by name (origin in the cache key)", () => {
    const l = compile({ preset: "page-turn" }, resolvePreset);
    const r = compile(
      { preset: "page-turn", direction: "right" },
      resolvePreset,
    );
    expect(r.name).not.toBe(l.name);
  });
});

describe("page-turn validation (§3.4)", () => {
  it.each(["up", "down", "top", "bottom", "diagonal"])(
    "direction %s is invalid with the exact fix",
    (direction) => {
      const r = validate({
        preset: "page-turn",
        direction,
      } as AnimationConfig);
      expect(r.valid).toBe(false);
      const err = r.errors.find((e) => e.field === "direction");
      expect(err?.fix).toBe('Use direction: "left" or "right".');
      expect(err?.received).toBe(direction);
    },
  );

  it("playback direction values are removed (#156): reverse rejects, swing is the mechanism", () => {
    const r = validate({ preset: "page-turn", direction: "reverse" } as never);
    expect(r.valid).toBe(false);
    expect(r.errors[0].fix).toContain("swing");
  });

  it.each([
    [{ angle: 180 }, true],
    [{ angle: -180 }, true],
    [{ angle: 181 }, false],
    [{ angle: Number.NaN }, false],
    [{ angle: "90" }, false],
    [{ perspective: 1 }, true],
    [{ perspective: 0 }, false],
    [{ perspective: -1000 }, false],
    [{ depth: -2000 }, true],
    [{ depth: 2000 }, true],
    [{ depth: 2001 }, false],
    [{ depth: "deep" }, false],
  ])("params %o valid=%s", (params, valid) => {
    const r = validate({ preset: "page-turn", ...params } as AnimationConfig);
    expect(r.valid).toBe(valid);
    if (!valid) {
      const field = Object.keys(params)[0];
      const err = r.errors.find((e) => e.field === field);
      expect(err).toBeDefined();
      expect(err?.fix).toContain(`Use ${field}:`);
    }
  });

  it("angle/perspective/depth are rejected on presets that do not take them", () => {
    for (const params of [{ angle: 90 }, { perspective: 800 }, { depth: -10 }]) {
      expect(validate({ preset: "fade", ...params }).valid).toBe(false);
    }
  });
});

describe("page-turn declarative equivalence (§10.2)", () => {
  it("attributes compile identically to the JS config", () => {
    const el = html(
      '<div data-animin="page-turn" data-animin-direction="right" ' +
        'data-animin-mode="exit" data-animin-duration="800" ' +
        'data-animin-angle="45" data-animin-perspective="800" ' +
        'data-animin-depth="-150"></div>',
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    const js: AnimationConfig = {
      preset: "page-turn",
      direction: "right",
      mode: "exit",
      duration: 800,
      angle: 45,
      perspective: 800,
      depth: -150,
    };
    const a = compile(parsed.config, resolvePreset);
    const b = compile(js, resolvePreset);
    expect(a.name).toBe(b.name);
    expect(a.keyframes).toEqual(b.keyframes);
    expect(a.origin).toBe("right center");
    expect(a.origin).toBe(b.origin);
  });

  it("scan() wires page-turn and applies the hinge origin", () => {
    const el = html(
      '<div data-animin="page-turn" data-animin-direction="right"></div>',
    ) as HTMLElement;
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
    expect(el.style.getPropertyValue("transform-origin")).toBe(
      "right center",
    );
    const sheet =
      document.querySelector("style[data-animin]")?.textContent ?? "";
    expect(sheet).toContain("rotateY(var(--an-from-tilt-y, 90deg))");
  });

  it("scan() rejects up direction with a warning, leaving it unwired", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = html(
      '<div data-animin="page-turn" data-animin-direction="up"></div>',
    );
    scan(document.body);
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    expect(warn.mock.calls.flat().join(" ")).toContain(
      'Use direction: "left" or "right".',
    );
    warn.mockRestore();
  });
});

describe("page-turn sequence string (§10.4)", () => {
  it("parses ang/per/dep/dir and compiles identically to JS", () => {
    const parsed = parseSequenceString(
      "page-turn dir:r ang:45 per:800 dep:-150 dur:800ms ext",
    );
    expect(parsed.error).toBeUndefined();
    const step = parsed.config!.steps[0].config as AnimationConfig;
    expect(step).toMatchObject({
      preset: "page-turn",
      direction: "right",
      angle: 45,
      perspective: 800,
      depth: -150,
      duration: 800,
      mode: "exit",
    });
    const a = compile(step, resolvePreset);
    const b = compile(
      {
        preset: "page-turn",
        direction: "right",
        angle: 45,
        perspective: 800,
        depth: -150,
        duration: 800,
        mode: "exit",
      },
      resolvePreset,
    );
    expect(a.name).toBe(b.name);
    expect(a.keyframes).toEqual(b.keyframes);
    expect(a.origin).toBe(b.origin);
  });

  it("accepts deg/px suffixes and the spec example", () => {
    const parsed = parseSequenceString(
      "page-turn dir:l ang:90deg per:1000px dep:0px dur:800ms",
    );
    expect(parsed.error).toBeUndefined();
    const step = parsed.config!.steps[0].config as AnimationConfig;
    expect(step).toMatchObject({ angle: 90, perspective: 1000, depth: 0 });
  });

  it.each([
    "page-turn ang:abc",
    "page-turn ang:90px",
    "page-turn per:1000deg",
    "page-turn dep:deep",
    "page-turn ang:",
    "page-turn ang:90 ang:45",
    "page-turn per:800 per:900",
    "page-turn dep:1 dep:2",
    "page-turn ang:181",
    "page-turn ang:-181",
    "page-turn per:0",
    "page-turn per:-5",
    "page-turn dep:2001",
    "page-turn dep:-2001",
    "fade ang:90",
    "fade per:800",
    "fade dep:-10",
    "page-turn dir:u",
    "page-turn dir:d",
    "coverflow ang:45",
  ])("rejects whole string: %s", (value) => {
    const parsed = parseSequenceString(value);
    expect(parsed.config).toBeUndefined();
    expect(parsed.error).toBeTruthy();
  });

  it("composes in parallel/series groups", () => {
    const parsed = parseSequenceString(
      "(page-turn dir:l ext + fade) | page-turn dir:r ent",
    );
    expect(parsed.error).toBeUndefined();
    expect(parsed.config!.steps).toHaveLength(2);
  });
});

describe("page-turn reduced motion (§12)", () => {
  it("degrades to fade: opacity only, no rotation, capped duration", () => {
    setReducedMotion(true);
    const c = compile({ preset: "page-turn", mode: "exit" }, resolvePreset);
    expect(c.timing.duration).toBe(200);
    for (const kf of c.keyframes) {
      expect(kf.transform).toBeUndefined();
    }
    expect(c.keyframes.map((k) => k.opacity)).toEqual([1, 1, 0]);
    expect(c.cssText).not.toContain("rotateY");
  });

  it("in mode ends visible under reduced motion", () => {
    setReducedMotion(true);
    const c = compile({ preset: "page-turn" }, resolvePreset);
    expect(c.keyframes.at(-1)?.opacity).toBe(1);
    expect(c.keyframes.every((k) => k.transform === undefined)).toBe(true);
  });
});
