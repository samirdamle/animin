// @vitest-environment jsdom
// #121: `distance` wired to slide-out / float / shake / bounce /
// assemble (defaults = the old fixed travel, unspecified compiled
// name/keyframes/cssText byte-identical). Ken-burns pan and marquee
// travel stay fixed/structural — distance rejects there.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  animin,
  clearCompileCache,
  compile,
  resolvePreset,
  scan,
  validate,
} from "../src/index";
import type { AnimationConfig } from "../src/index";
import { PRESET_META, PRESET_NAMES } from "../src/preset-meta";
import { parseAttributes, parseSequenceString } from "../src/scan";
import "../src/presets/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const WIRED = ["slide-out", "float", "shake", "bounce", "assemble"] as const;
const DEFAULTS: Record<string, number> = {
  "slide-out": 64,
  float: 10,
  shake: 8,
  bounce: 12,
  assemble: 24,
};

function el(html: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  const node = wrap.firstElementChild!;
  document.body.appendChild(node);
  return node;
}

const transforms = (cfg: AnimationConfig) =>
  compile(cfg, resolvePreset).keyframes.map((k) => k.transform);

beforeEach(() => {
  clearCompileCache();
  resetWaapi();
  installWaapi();
  document.body.innerHTML = "";
});

afterEach(() => {
  document.querySelector("style[data-animin]")?.remove();
  vi.restoreAllMocks();
});

describe("distance wiring (#121)", () => {
  it("the distance-param set is exactly the travel presets", () => {
    expect(
      PRESET_NAMES.filter((n) => PRESET_META[n][2].distance !== undefined),
    ).toEqual([
      "fade-up", "fade-down", "fade-left", "fade-right",
      "rise-out", "slide-out", "shake", "bounce", "float", "assemble",
    ]);
    for (const preset of WIRED) {
      expect(validate({ preset, distance: 10 }).valid, preset).toBe(true);
    }
  });

  it("unspecified is byte-identical (name + cssText captured pre-#121)", () => {
    const pins: Record<string, [string, string]> = {
      "slide-out": [
        "an-bd6707",
        "@keyframes an-bd6707{0%{opacity:1;transform:translate(var(--an-x, 0px), var(--an-y, 0px));animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1))}100%{opacity:0;transform:translate(-64px, 0px)}}",
      ],
      float: [
        "an-9d4e99",
        "@keyframes an-9d4e99{0%{transform:translate(var(--an-x, 0px), var(--an-y, 0px));animation-timing-function:var(--an-easing,cubic-bezier(0.42, 0, 0.58, 1))}100%{transform:translate(0px, -10px)}}",
      ],
      shake: ["an-fc2906", "translate(-8px, 0px)"],
      bounce: ["an-45ec7c", "translate(0px, -12px)"],
    };
    for (const [preset, [name, css]] of Object.entries(pins)) {
      const c = compile({ preset } as AnimationConfig, resolvePreset);
      expect(c.name, preset).toBe(name);
      expect(c.cssText, preset).toContain(css);
      // The one addition: the --an-distance retune knob at the default.
      expect(c.variables["--an-distance"], preset).toBe(
        `${DEFAULTS[preset]}px`,
      );
      // Explicit default distance compiles identically to unspecified.
      const explicit = compile(
        { preset, distance: DEFAULTS[preset] } as AnimationConfig,
        resolvePreset,
      );
      expect(explicit.name, preset).toBe(name);
      expect(explicit.keyframes, preset).toEqual(c.keyframes);
    }
  });

  it("slide-out: distance is the travel, both edges and mode-in", () => {
    expect(transforms({ preset: "slide-out", distance: 100 })).toEqual([
      "translate(0px, 0px)",
      "translate(-100px, 0px)",
    ]);
    expect(
      transforms({
        preset: "slide-out",
        direction: "right",
        distance: 100,
      } as AnimationConfig),
    ).toEqual(["translate(0px, 0px)", "translate(100px, 0px)"]);
    expect(
      transforms({ preset: "slide-out", mode: "in", distance: 100 }),
    ).toEqual(["translate(-100px, 0px)", "translate(0px, 0px)"]);
    expect(transforms({ preset: "slide-out", distance: "2em" })).toEqual([
      "translate(0px, 0px)",
      "translate(calc(-1 * 2em), 0px)",
    ]);
    expect(
      transforms({
        preset: "slide-out",
        direction: "right",
        distance: "2em",
      } as AnimationConfig),
    ).toEqual(["translate(0px, 0px)", "translate(2em, 0px)"]);
  });

  it("float: distance is the drift", () => {
    expect(transforms({ preset: "float", distance: 25 })).toEqual([
      "translate(0px, 0px)",
      "translate(0px, -25px)",
    ]);
    expect(transforms({ preset: "float", distance: 0 })).toEqual([
      "translate(0px, 0px)",
      "translate(0px, 0px)",
    ]);
  });

  it("shake: distance is the peak amplitude, inner stops 0.75x, both axes", () => {
    expect(transforms({ preset: "shake", distance: 16 })).toEqual([
      "translate(0px, 0px)",
      "translate(-16px, 0px)",
      "translate(16px, 0px)",
      "translate(-12px, 0px)",
      "translate(12px, 0px)",
      "translate(0px, 0px)",
    ]);
    expect(
      transforms({
        preset: "shake",
        direction: "top",
        distance: 16,
      } as AnimationConfig),
    ).toEqual([
      "translate(0px, 0px)",
      "translate(0px, -16px)",
      "translate(0px, 16px)",
      "translate(0px, -12px)",
      "translate(0px, 12px)",
      "translate(0px, 0px)",
    ]);
    // Vertical with no distance keeps the old amplitudes exactly.
    expect(
      transforms({ preset: "shake", direction: "bottom" } as AnimationConfig),
    ).toContain("translate(0px, -8px)");
    expect(transforms({ preset: "shake", distance: "2em" })).toEqual([
      "translate(0px, 0px)",
      "translate(calc(-1 * 2em), 0px)",
      "translate(2em, 0px)",
      "translate(calc(-0.75 * 2em), 0px)",
      "translate(calc(0.75 * 2em), 0px)",
      "translate(0px, 0px)",
    ]);
  });

  it("bounce: distance is the amplitude toward every edge", () => {
    const cases: Array<[string, string]> = [
      ["top", "translate(0px, -24px)"],
      ["bottom", "translate(0px, 24px)"],
      ["left", "translate(-24px, 0px)"],
      ["right", "translate(24px, 0px)"],
    ];
    for (const [direction, peak] of cases) {
      expect(
        transforms({
          preset: "bounce",
          direction,
          distance: 24,
        } as AnimationConfig)[1],
        direction,
      ).toBe(peak);
    }
    expect(
      transforms({
        preset: "bounce",
        direction: "left",
        distance: "2em",
      } as AnimationConfig)[1],
    ).toBe("translate(calc(-1 * 2em), 0px)");
  });

  it("assemble: distance forwards to every child's fade-up", () => {
    const node = el(`<div><span></span><span></span><span></span></div>`);
    animin(node, { preset: "assemble", distance: 48 });
    expect(animateCalls).toHaveLength(3);
    for (const call of animateCalls) {
      expect(call.keyframes[0].transform).toBe("translate(0px, 48px)");
      expect(call.keyframes[1].transform).toBe("translate(0px, 0px)");
    }
    // Unspecified keeps the child default (24).
    resetWaapi();
    installWaapi();
    animin(node, { preset: "assemble" });
    expect(animateCalls[0].keyframes[0].transform).toBe(
      "translate(0px, 24px)",
    );
  });

  it("invalid distance rejects on every wired preset; ken-burns/marquee reject distance at all", () => {
    for (const preset of WIRED) {
      const { valid, errors } = validate({ preset, distance: "nope" });
      expect(valid, preset).toBe(false);
      expect(errors).toHaveLength(1);
      expect(errors[0].field).toBe("distance");
      expect(errors[0].expected).toBe("a CSS length");
    }
    for (const preset of ["ken-burns", "marquee", "spin", "pulse"]) {
      const { valid, errors } = validate({ preset, distance: 10 });
      expect(valid, preset).toBe(false);
      expect(errors[0].field).toBe("distance");
      expect(errors[0].fix).toBe('Remove "distance".');
    }
  });

  it("JS / attribute / string surfaces compile identically", () => {
    for (const preset of ["slide-out", "float", "shake", "bounce"]) {
      const js = compile({ preset, distance: 40 } as AnimationConfig, resolvePreset);
      const node = el(
        `<div data-animin="${preset}" data-animin-distance="40"></div>`,
      );
      const parsed = parseAttributes(node);
      expect(parsed.errors, preset).toEqual([]);
      expect(parsed.config.distance, preset).toBe(40);
      expect(compile(parsed.config, resolvePreset).name, preset).toBe(js.name);
      const str = parseSequenceString(`${preset} dist:40`);
      expect(str.error, preset).toBeUndefined();
      const leaf = (str.config as { steps?: Array<{ config: AnimationConfig }> })
        .steps
        ? (str.config as { steps: Array<{ config: AnimationConfig }> }).steps[0]
            .config
        : (str.config as AnimationConfig);
      expect(leaf.distance, preset).toBe(40);
      expect(compile(leaf, resolvePreset).name, preset).toBe(js.name);
      node.remove();
    }
    // Assemble parses on both declarative surfaces too.
    const node = el(
      `<div data-animin="assemble" data-animin-distance="48"><span></span></div>`,
    );
    expect(parseAttributes(node).config.distance).toBe(48);
    expect(parseSequenceString("assemble dist:48").error).toBeUndefined();
    // String dist: on a non-distance preset fails the whole string.
    const bad = parseSequenceString("ken-burns dist:10");
    expect(bad.config).toBeUndefined();
    expect(bad.error).toContain('does not apply to preset "ken-burns"');
  });

  it("class surface: .an-<wired> wires at the default distance", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = el(
      `<div>${["slide-out", "float", "shake", "bounce"]
        .map((preset) => `<div class="an-${preset}"></div>`)
        .join("")}</div>`,
    );
    scan(root);
    expect(warn).not.toHaveBeenCalled();
    const css = document.querySelector("style[data-animin]")?.textContent ?? "";
    for (const preset of ["slide-out", "float", "shake", "bounce"]) {
      expect(css).toContain(`.an-${preset}`);
      expect(css).toContain(
        compile({ preset } as AnimationConfig, resolvePreset).name,
      );
    }
  });
});
