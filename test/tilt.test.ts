// @vitest-environment jsdom
// Tilt primitive tests (spec §4.1, #108): validation boundaries, exact
// locked transform order, CSS variables, WAAPI/CSS equivalence, the
// 2D byte-identical regression pin, reduced motion, SVG degradation,
// and the declarative scan path.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animin, clearCompileCache, compile, scan, validate } from "../src/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const tiltCfg = (extra?: Record<string, unknown>) => ({
  effects: [
    {
      name: "tilt" as const,
      from: { y: -45, perspective: 1000, depth: -140 },
      to: { y: 0, depth: 0 },
    },
  ],
  ...extra,
});

beforeEach(() => {
  clearCompileCache();
  installWaapi();
  resetWaapi();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).matchMedia;
  vi.restoreAllMocks();
});

describe("tilt validation", () => {
  it("accepts boundary values and identity", () => {
    for (const v of [
      { x: -180, y: 180, perspective: 1, depth: -2000 },
      { x: 180, y: -180, perspective: 10000, depth: 2000 },
      {},
      { perspective: 800 },
    ]) {
      const r = validate({ effects: [{ name: "tilt", from: v, to: {} }] });
      expect(r.valid, JSON.stringify(v)).toBe(true);
    }
  });

  it.each([
    [{ x: -181 }, "effects[0].from.x", "a number of degrees, -180–180", "Use x: -45."],
    [{ x: 181 }, "effects[0].from.x", "a number of degrees, -180–180", "Use x: -45."],
    [{ y: Number.NaN }, "effects[0].from.y", "a number of degrees, -180–180", "Use y: -45."],
    [{ y: "45" }, "effects[0].from.y", "a number of degrees, -180–180", "Use y: -45."],
    [{ perspective: 0 }, "effects[0].from.perspective", "a number of px > 0", "Use perspective: 1000."],
    [{ perspective: -100 }, "effects[0].from.perspective", "a number of px > 0", "Use perspective: 1000."],
    [{ perspective: Number.POSITIVE_INFINITY }, "effects[0].from.perspective", "a number of px > 0", "Use perspective: 1000."],
    [{ depth: -2001 }, "effects[0].from.depth", "a number of px, -2000–2000", "Use depth: -140."],
    [{ depth: 2001 }, "effects[0].from.depth", "a number of px, -2000–2000", "Use depth: -140."],
  ])("rejects %o with field/expected/fix", (value, field, expected, fix) => {
    const r = validate({ effects: [{ name: "tilt", from: value }] } as never);
    expect(r.valid).toBe(false);
    const err = r.errors.find((e) => e.field === field);
    expect(err).toBeDefined();
    expect(err!.expected).toBe(expected);
    expect(err!.fix).toBe(fix);
    expect(err!.code).toBe("ANIMIN_INVALID_CONFIG");
  });

  it("rejects unknown keys, non-objects, and bad keyframe entries", () => {
    const unknown = validate({
      effects: [{ name: "tilt", from: { z: 10 } }],
    } as never);
    expect(unknown.valid).toBe(false);
    expect(unknown.errors[0].field).toBe("effects[0].from.z");

    const nonObject = validate({
      effects: [{ name: "tilt", from: -45 }],
    } as never);
    expect(nonObject.valid).toBe(false);
    expect(nonObject.errors[0].field).toBe("effects[0].from");
    expect(nonObject.errors[0].expected).toBe("a tilt object");

    const badKf = validate({
      effects: [
        {
          name: "tilt",
          keyframes: [{ y: -45 }, { value: { y: 999 }, offset: 1 }],
        },
      ],
    } as never);
    expect(badKf.valid).toBe(false);
    expect(
      badKf.errors.some((e) => e.field === "effects[0].keyframes[1].value.y"),
    ).toBe(true);
  });
});

describe("tilt compilation", () => {
  it("compiles tilt-only to the locked 3D transform", () => {
    const c = compile(tiltCfg() as never);
    expect(c.keyframes[0].transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, -140px) rotateX(0deg) rotateY(-45deg)",
    );
    expect(c.keyframes[1].transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg)",
    );
  });

  it("merges tilt with translate/rotate/scale in locked order, any config order", () => {
    const c = compile({
      effects: [
        { name: "scale", from: 0.88, to: 1 },
        { name: "rotate", from: 5, to: 0 },
        { name: "tilt", from: { x: 10, y: -45, depth: -140 }, to: { x: 0, y: 0, depth: 0 } },
        { name: "translate", from: { x: -120, y: 8 }, to: { x: 0, y: 0 } },
      ],
    } as never);
    expect(c.keyframes[0].transform).toBe(
      "perspective(1000px) translate3d(-120px, 8px, -140px) rotateX(10deg) rotateY(-45deg) rotate(5deg) scale(0.88)",
    );
    expect(c.keyframes[1].transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) rotate(0deg) scale(1)",
    );
  });

  it("keeps perspective constant across stops (first specified wins)", () => {
    const c = compile({
      effects: [
        { name: "tilt", from: { y: -45, perspective: 800 }, to: { y: 0 } },
      ],
    } as never);
    expect(c.keyframes[0].transform).toContain("perspective(800px)");
    expect(c.keyframes[1].transform).toContain("perspective(800px)");
    expect(c.variables["--an-perspective"]).toBe("800px");
  });

  it("supports keyframes with explicit offsets", () => {
    const c = compile({
      effects: [
        {
          name: "tilt",
          keyframes: [
            { value: { y: -90, depth: -200 }, offset: 0 },
            { value: { y: -45, depth: -100 }, offset: 0.25 },
            { value: { y: 0, depth: 0 }, offset: 1 },
          ],
        },
      ],
    } as never);
    expect(c.keyframes.map((k) => k.offset)).toEqual([0, 0.25, 1]);
    expect(c.keyframes[1].transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, -100px) rotateX(0deg) rotateY(-45deg)",
    );
  });

  it("writes all seven tilt variables and references from/to vars in CSS", () => {
    const c = compile(tiltCfg() as never);
    expect(c.variables).toMatchObject({
      "--an-from-tilt-x": "0deg",
      "--an-to-tilt-x": "0deg",
      "--an-from-tilt-y": "-45deg",
      "--an-to-tilt-y": "0deg",
      "--an-perspective": "1000px",
      "--an-from-depth": "-140px",
      "--an-to-depth": "0px",
    });
    // WAAPI keyframes carry literals; CSS text carries the var refs —
    // same keyframe set, two renderings (equivalence).
    expect(c.cssText).toContain("perspective(var(--an-perspective, 1000px))");
    expect(c.cssText).toContain("var(--an-from-depth, -140px)");
    expect(c.cssText).toContain("rotateY(var(--an-from-tilt-y, -45deg))");
    expect(c.cssText).toContain("var(--an-to-depth, 0px)");
    expect(c.cssText).toContain("rotateY(var(--an-to-tilt-y, 0deg))");
    // Tilt-only must not reference translate variables.
    expect(c.cssText).not.toContain("--an-x");
    expect(c.cssText).not.toContain("--an-y");
    expect(c.variables["--an-x"]).toBeUndefined();
  });

  it("references translate vars inside translate3d when translate is present", () => {
    const c = compile({
      effects: [
        { name: "translate", from: { x: -120, y: 8 }, to: { x: 0, y: 0 } },
        { name: "tilt", from: { y: -45, depth: -140 }, to: { y: 0 } },
      ],
    } as never);
    expect(c.cssText).toContain(
      "translate3d(var(--an-x, -120px), var(--an-y, 8px), var(--an-from-depth, -140px))",
    );
  });

  it("pins 2D-only output byte-identically (name, keyframes, cssText)", () => {
    const c = compile({
      effects: [
        { name: "translate", from: { x: 10, y: 20 }, to: { x: 0, y: 0 } },
        { name: "rotate", from: 0, to: 45 },
        { name: "scale", from: 2, to: 1 },
        { name: "opacity", from: 0, to: 1 },
      ],
    } as never);
    expect(c.name).toBe("an-6f1b11");
    expect(c.keyframes[0].transform).toBe(
      "translate(10px, 20px) rotate(0deg) scale(2)",
    );
    expect(c.cssText).toBe(
      "@keyframes an-6f1b11{0%{opacity:0;transform:translate(var(--an-x, 10px), var(--an-y, 20px)) rotate(var(--an-rotate, 0deg)) scale(var(--an-scale, 2));animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}100%{opacity:1;transform:translate(0px, 0px) rotate(45deg) scale(1)}}",
    );
  });

  it("inverts tilt under mode exit (Rule M)", () => {
    const c = compile(tiltCfg({ mode: "exit" }) as never);
    expect(c.keyframes[0].transform).toContain("rotateY(0deg)");
    expect(c.keyframes[1].transform).toContain("rotateY(-45deg)");
    expect(c.timing.duration).toBe(400);
  });
});

describe("tilt playback", () => {
  it("sets centre transform-origin by default; Rule N origin wins", () => {
    document.body.innerHTML = '<div id="a"></div><div id="b"></div>';
    animin(document.getElementById("a")!, tiltCfg() as never);
    expect(
      (document.getElementById("a") as HTMLElement).style.getPropertyValue(
        "transform-origin",
      ),
    ).toBe("center");
    animin(
      document.getElementById("b")!,
      tiltCfg({ origin: "left center" }) as never,
    );
    expect(
      (document.getElementById("b") as HTMLElement).style.getPropertyValue(
        "transform-origin",
      ),
    ).toBe("left center");
  });

  it("drops rotation/depth under reduced motion, opacity remains", () => {
    const stub = vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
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
    const c = compile({
      effects: [
        { name: "opacity", from: 0, to: 1 },
        { name: "tilt", from: { y: -45, depth: -140 }, to: { y: 0 } },
      ],
      duration: 600,
    } as never);
    expect(c.keyframes.every((k) => !("transform" in k))).toBe(true);
    expect(c.keyframes[0].opacity).toBe(0);
    expect(c.keyframes[1].opacity).toBe(1);
    expect(c.timing.duration).toBe(200);
    expect(c.variables["--an-from-tilt-y"]).toBeUndefined();
  });

  it("degrades tilt on SVG to opacity-only with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg><div id="d"></div>';
    const path = document.getElementById("p")!;
    animin(path, {
      effects: [
        { name: "opacity", from: 0, to: 1 },
        { name: "tilt", from: { y: -45, depth: -140 }, to: { y: 0 } },
        { name: "filter", from: { blur: 8 }, to: { blur: 0 } },
      ],
    } as never);
    const call = animateCalls.find((c) => c.target === path)!;
    expect(call.keyframes.every((k) => !("transform" in k))).toBe(true);
    expect(call.keyframes.every((k) => !("filter" in k))).toBe(true);
    expect(call.keyframes[0].opacity).toBe(0);
    expect(call.keyframes[1].opacity).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("tilt is not supported on SVG"),
    );
    // HTML target still gets the full 3D transform.
    animin(document.getElementById("d")!, tiltCfg() as never);
    const htmlCall = animateCalls.find(
      (c) => c.target === document.getElementById("d"),
    )!;
    expect(htmlCall.keyframes[0].transform).toContain("perspective(1000px)");
  });

  it("routes declarative SVG tilt through WAAPI degradation via scan", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    document.body.innerHTML =
      '<svg><path id="p" data-animin="custom" ' +
      'data-animin-effects=\'[{"name":"opacity","from":0,"to":1},{"name":"tilt","from":{"y":-45},"to":{"y":0}}]\' ' +
      'd="M0 0h10v10H0z"/></svg>';
    scan(document);
    const path = document.getElementById("p")!;
    const call = animateCalls.find((c) => c.target === path);
    expect(call).toBeDefined();
    expect(call!.keyframes.every((k) => !("transform" in k))).toBe(true);
    expect(call!.keyframes[0].opacity).toBe(0);
  });
});
