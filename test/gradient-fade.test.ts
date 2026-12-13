// @vitest-environment jsdom
// Gradient-fade + mask primitive tests (spec §4.1, §8.1, §10, §12; #146).
//
// Pins: direction travel semantics on all four edges (exact gradient
// stops), softness bounds/invalid values on every surface (JS preset,
// custom mask effect, attributes, sequence string), Enter/Exit front
// direction (Exit removes behind a front travelling the same way —
// not a retreat), author-mask snapshot/restore incl. cancel,
// reduced-motion plain-opacity degradation, WAAPI/CSS cross-path
// equivalence, string/attribute/class equivalence, and that the
// directional fades are unchanged (opacity + translate, no mask).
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
  document.head.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const masks = (c: ReturnType<typeof compile>) =>
  c.keyframes.map((k) => k.maskImage);

describe("gradient-fade direction travel (§8.1)", () => {
  it("default bottom: front travels top → bottom, 600ms, mask only", () => {
    const c = compile({ preset: "gradient-fade" }, resolvePreset);
    expect(c.timing.duration).toBe(600);
    expect(masks(c)).toEqual([
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
    ]);
    // Position carries the motion (gradients do not interpolate).
    expect(c.keyframes.map((k) => k.maskPosition)).toEqual([
      "0 385.714286%",
      "0 0%",
    ]);
    expect(c.keyframes[0].maskSize).toBe("100% 135%");
    expect(c.keyframes[0].maskRepeat).toBe("no-repeat");
    // Stationary: no transform, no opacity anywhere.
    for (const kf of c.keyframes) {
      expect(kf.transform).toBeUndefined();
      expect(kf.opacity).toBeUndefined();
      expect(
        (kf as Record<string, unknown>).webkitMaskImage,
      ).toBe(kf.maskImage);
    }
  });

  it.each([
    ["top", "to top"],
    ["bottom", "to bottom"],
    ["left", "to left"],
    ["right", "to right"],
  ] as const)("direction %s travels %s", (direction, fragment) => {
    const c = compile(
      { preset: "gradient-fade", direction },
      resolvePreset,
    );
    expect(masks(c)[0]).toContain(`linear-gradient(${fragment},`);
    expect(masks(c)[1]).toContain(`linear-gradient(${fragment},`);
  });

  it("softness 0 is a hard front; softness 1 spans the element", () => {
    const hard = compile(
      { preset: "gradient-fade", softness: 0 },
      resolvePreset,
    );
    expect(masks(hard)).toEqual([
      "linear-gradient(to bottom, black 100%, transparent 100%)",
      "linear-gradient(to bottom, black 100%, transparent 100%)",
    ]);
    expect(hard.keyframes.map((k) => k.maskPosition)).toEqual([
      "0 100100%",
      "0 0%",
    ]);
    const soft = compile(
      { preset: "gradient-fade", softness: 1 },
      resolvePreset,
    );
    expect(masks(soft)).toEqual([
      "linear-gradient(to bottom, black 50%, transparent 100%)",
      "linear-gradient(to bottom, black 50%, transparent 100%)",
    ]);
    expect(soft.keyframes.map((k) => k.maskPosition)).toEqual([
      "0 200%",
      "0 0%",
    ]);
  });

  it("custom mask effect: mid-front stops are exact", () => {
    const c = compile({
      effects: [
        {
          name: "mask",
          from: { direction: "right", softness: 0.5, at: 0.5 },
          to: { direction: "right", softness: 0.5, at: 1 },
        },
      ],
    });
    expect(masks(c)).toEqual([
      "linear-gradient(to right, black 66.666667%, transparent 100%)",
      "linear-gradient(to right, black 66.666667%, transparent 100%)",
    ]);
    expect(c.keyframes.map((k) => k.maskPosition)).toEqual([
      "150% 0",
      "0% 0",
    ]);
    expect(c.keyframes[0].maskSize).toBe("150% 100%");
  });

  it("mask identity (no from/to) is fully revealed", () => {
    const c = compile({ effects: [{ name: "mask" }] });
    expect(masks(c)).toEqual([
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
    ]);
    expect(c.keyframes.map((k) => k.maskPosition)).toEqual([
      "0 0%",
      "0 0%",
    ]);
  });
});

describe("gradient-fade Exit (Rule M)", () => {
  it("mode out removes behind a front travelling the same direction", () => {
    const c = compile(
      { preset: "gradient-fade", mode: "out" },
      resolvePreset,
    );
    expect(c.timing.duration).toBe(400);
    // Top disappears first: transparent behind (above) the front,
    // black ahead — NOT the enter gradient played backwards.
    expect(masks(c)).toEqual([
      "linear-gradient(to bottom, transparent 0%, black 25.925926%)",
      "linear-gradient(to bottom, transparent 0%, black 25.925926%)",
    ]);
    expect(c.keyframes.map((k) => k.maskPosition)).toEqual([
      "0 100%",
      "0 -285.714286%",
    ]);
  });

  it("mode out with direction left removes left first", () => {
    const c = compile(
      { preset: "gradient-fade", direction: "left", mode: "out" },
      resolvePreset,
    );
    expect(masks(c)[0]).toBe(
      "linear-gradient(to left, transparent 0%, black 25.925926%)",
    );
    expect(c.keyframes.map((k) => k.maskPosition)).toEqual([
      "0% 0",
      "385.714286% 0",
    ]);
  });

  it("custom mask hide + mode in reveals again (toggle, same travel)", () => {
    const c = compile({
      effects: [
        {
          name: "mask",
          from: { hide: true, at: 0 },
          to: { hide: true, at: 1 },
        },
      ],
      mode: "out",
    });
    expect(masks(c)).toEqual([
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
    ]);
  });
});

describe("softness validation on every surface", () => {
  it.each([-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY, "0.5"])(
    "preset softness %s is rejected",
    (softness) => {
      const r = validate({ preset: "gradient-fade", softness });
      expect(r.valid).toBe(false);
      expect(r.errors[0].field).toBe("softness");
    },
  );

  it.each([0, 0.35, 1])("preset softness %s is accepted", (softness) => {
    expect(validate({ preset: "gradient-fade", softness }).valid).toBe(true);
  });

  it("softness on a preset without one is rejected", () => {
    expect(validate({ preset: "fade", softness: 0.5 }).valid).toBe(false);
  });

  it("custom mask softness/at/direction/hide are validated", () => {
    const bad = (v: unknown) =>
      validate({
        effects: [{ name: "mask", from: v, to: { at: 1 } }],
      } as AnimationConfig).valid;
    expect(bad({ softness: 2 })).toBe(false);
    expect(bad({ softness: "0.5" })).toBe(false);
    expect(bad({ at: -1 })).toBe(false);
    expect(bad({ at: Number.NaN })).toBe(false);
    expect(bad({ direction: "up" })).toBe(false);
    expect(bad({ hide: "yes" })).toBe(false);
    expect(bad({ bogus: 1 })).toBe(false);
    expect(bad("gradient")).toBe(false);
    expect(bad({ direction: "left", softness: 0, at: 1, hide: true })).toBe(
      true,
    );
  });

  it("unknown primitive suggests mask by name", () => {
    const r = validate({
      effects: [{ name: "masks", from: {}, to: {} }],
    } as unknown as AnimationConfig);
    expect(r.valid).toBe(false);
    expect(r.errors[0].message).toContain('"mask"');
  });

  it("attribute softness parses and validates", () => {
    const ok = html(
      '<div data-animin="gradient-fade" data-animin-direction="left" data-animin-softness="0.5"></div>',
    );
    const parsed = parseAttributes(ok);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toMatchObject({
      preset: "gradient-fade",
      direction: "left",
      softness: 0.5,
    });
    const bad = html(
      '<div data-animin="gradient-fade" data-animin-softness="2"></div>',
    );
    expect(parseAttributes(bad).errors.length).toBeGreaterThan(0);
    const badDir = html(
      '<div data-animin="gradient-fade" data-animin-direction="up"></div>',
    );
    expect(parseAttributes(badDir).errors.length).toBeGreaterThan(0);
  });

  it("sequence string soft:/dir: parse; bad values fail whole string", () => {
    const ok = parseSequenceString("gradient-fade dir:d soft:0.5 out");
    expect(ok.error).toBeUndefined();
    expect(ok.config?.steps[0].config).toMatchObject({
      preset: "gradient-fade",
      direction: "bottom",
      softness: 0.5,
      mode: "out",
    });
    expect(parseSequenceString("gradient-fade soft:2").error).toBeDefined();
    expect(parseSequenceString("gradient-fade soft:-0.5").error).toBeDefined();
    expect(parseSequenceString("gradient-fade soft:abc").error).toBeDefined();
    expect(parseSequenceString("fade soft:0.5").error).toBeDefined();
    expect(
      parseSequenceString("gradient-fade soft:0.5 soft:0.6").error,
    ).toBeDefined();
  });
});

describe("cross-path equivalence (§4.3, §10.2)", () => {
  it("JS, attribute, and string spellings compile identically", () => {
    const js = compile(
      { preset: "gradient-fade", direction: "left", softness: 0.5 },
      resolvePreset,
    );
    const el = html(
      '<div data-animin="gradient-fade" data-animin-direction="left" data-animin-softness="0.5"></div>',
    );
    const attr = compile(parseAttributes(el).config, resolvePreset);
    const str = parseSequenceString("gradient-fade dir:l soft:0.5");
    const strCfg = str.config!.steps[0].config as AnimationConfig;
    const viaString = compile(strCfg, resolvePreset);
    expect(attr.name).toBe(js.name);
    expect(attr.keyframes).toEqual(js.keyframes);
    expect(viaString.name).toBe(js.name);
    expect(viaString.keyframes).toEqual(js.keyframes);
  });

  it("generated CSS carries mask-image and -webkit-mask-image", () => {
    const c = compile({ preset: "gradient-fade" }, resolvePreset);
    expect(c.cssText).toContain(
      "mask-image:var(--an-mask, linear-gradient(to bottom, black 74.074074%, transparent 100%))",
    );
    expect(c.cssText).toContain("-webkit-mask-image:");
    expect(c.cssText).toContain("mask-position:0 385.714286%");
    expect(c.cssText).toContain("mask-position:0 0%");
    expect(c.cssText).toContain("mask-size:100% 135%");
    expect(c.variables["--an-mask"]).toBe(
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
    );
  });

  it(".an-gradient-fade class injects the same keyframes", () => {
    const el = html('<div class="an-gradient-fade"></div>');
    scan(document);
    const style = document.head.querySelector("style[data-animin]");
    expect(style?.textContent).toContain(".an-gradient-fade{");
    expect(style?.textContent).toContain("mask-image:");
    expect(el.classList.contains("an-gradient-fade")).toBe(true);
  });

  it("attribute scan wires gradient-fade on the CSS path", () => {
    const el = html(
      '<div data-animin="gradient-fade" data-animin-direction="right"></div>',
    );
    scan(document);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
    const style = document.head.querySelector("style[data-animin]");
    expect(style?.textContent).toContain("linear-gradient(to right,");
  });
});

describe("author mask snapshot/restore", () => {
  it("cancel restores the author's inline mask exactly", () => {
    const el = html(
      '<div style="mask-image: linear-gradient(red, blue)"></div>',
    ) as HTMLElement;
    const before = el.style.getPropertyValue("mask-image");
    expect(before).not.toBe("");
    const anim = animin(el, { preset: "gradient-fade" });
    expect(animateCalls.length).toBe(1);
    expect(animateCalls[0].keyframes[0].maskImage).toContain(
      "linear-gradient(to bottom,",
    );
    anim.cancel();
    expect(el.style.getPropertyValue("mask-image")).toBe(before);
    expect(el.style.getPropertyValue("mask-size")).toBe("");
    expect(el.style.getPropertyValue("mask-position")).toBe("");
    expect(el.style.getPropertyValue("mask-repeat")).toBe("");
  });

  it("cancel with no author mask leaves no mask behind", () => {
    const el = html("<div></div>") as HTMLElement;
    const anim = animin(el, { preset: "gradient-fade", mode: "out" });
    anim.cancel();
    expect(el.style.getPropertyValue("mask-image")).toBe("");
    expect(el.style.getPropertyValue("-webkit-mask-image")).toBe("");
  });

  it("a non-mask run never touches the author's mask on cancel", () => {
    const el = html(
      '<div style="mask-image: linear-gradient(red, blue)"></div>',
    ) as HTMLElement;
    const before = el.style.getPropertyValue("mask-image");
    const anim = animin(el, { preset: "fade" });
    el.style.setProperty("mask-image", "linear-gradient(green, gold)");
    anim.cancel();
    // Host's mid-run change survives: restore only touches what the
    // run itself snapshotted.
    expect(el.style.getPropertyValue("mask-image")).toContain("green");
    expect(before).toContain("red");
  });
});

describe("reduced motion (§12)", () => {
  it("enter degrades to a plain opacity fade ≤ 200ms, no mask", () => {
    setReducedMotion(true);
    const c = compile({ preset: "gradient-fade" }, resolvePreset);
    expect(c.timing.duration).toBeLessThanOrEqual(200);
    expect(c.keyframes.map((k) => k.opacity)).toEqual([0, 1]);
    expect(c.keyframes.every((k) => k.maskImage === undefined)).toBe(true);
  });

  it("exit degrades to opacity 1 → 0", () => {
    setReducedMotion(true);
    const c = compile(
      { preset: "gradient-fade", mode: "out" },
      resolvePreset,
    );
    expect(c.timing.duration).toBeLessThanOrEqual(200);
    expect(c.keyframes.map((k) => k.opacity)).toEqual([1, 0]);
  });

  it("instant jumps to the end mask state at 0ms", () => {
    setReducedMotion(true);
    const c = compile(
      { preset: "gradient-fade", reducedMotion: "instant" },
      resolvePreset,
    );
    expect(c.timing.duration).toBe(0);
    expect(masks(c)[1]).toBe(
      "linear-gradient(to bottom, black 74.074074%, transparent 100%)",
    );
  });
});

describe("directional fades unchanged", () => {
  it.each(["top", "bottom", "left", "right"])(
    "fade direction %s is still opacity + translate, no mask",
    (direction) => {
      const c = compile({ preset: "fade", direction }, resolvePreset);
      expect(c.keyframes.every((k) => k.maskImage === undefined)).toBe(true);
      expect(c.keyframes.some((k) => k.transform !== undefined)).toBe(true);
      expect(c.keyframes.map((k) => k.opacity)).toEqual([0, 1]);
    },
  );
});
