// @vitest-environment jsdom
// Target-effect module tests (spec §11, #143).
//
// The module is the single source for what happens to a target:
// SVG fill-box/centre origin, tilt centre origin, page-turn hinge,
// Rule N precedence, dash-length measurement, and idempotent
// restore. These tests drive it through its own interface —
// `applyTargetEffect` / `resolveOrigins` / `hasPerspectiveTransform`
// — and then pin WAAPI/CSS cross-path equivalence through `animin()`
// and `scan()`, so the two spellings can never drift again (#118).
// jsdom pins wiring, not paint (§16): origin rendering itself is
// Samir's eye on the live demo.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  animin,
  clearCompileCache,
  compile,
  resolvePreset,
  scan,
} from "../src/index";
import "../src/presets/index";
import {
  applyTargetEffect,
  hasPerspectiveTransform,
  resolveOrigins,
} from "../src/target";
import { installWaapi, resetWaapi } from "./waapi";

const tiltCfg = {
  effects: [
    {
      name: "tilt",
      from: { x: 0, y: -45, perspective: 1000, depth: 0 },
      to: { x: 0, y: 0, perspective: 1000, depth: 0 },
    },
  ],
  duration: 600,
};
const scaleCfg = {
  effects: [{ name: "scale", from: 0.5, to: 1 }],
  duration: 600,
};
const fadeCfg = {
  effects: [{ name: "opacity", from: 0, to: 1 }],
  duration: 600,
};

function html(s: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = s;
  const el = wrap.firstElementChild!;
  document.body.appendChild(el);
  return el;
}

const styleOf = (el: Element): CSSStyleDeclaration =>
  (el as unknown as HTMLElement).style;

const sheet = (): string =>
  document.querySelector("style[data-animin]")?.textContent ?? "";

function resetDom(): void {
  document.body.innerHTML = "";
  document
    .querySelectorAll("style[data-animin]")
    .forEach((s) => s.remove());
  clearCompileCache();
}

beforeEach(() => {
  resetDom();
  resetWaapi();
  installWaapi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("hasPerspectiveTransform", () => {
  it("is true only when a transform carries perspective()", () => {
    expect(
      hasPerspectiveTransform(compile(tiltCfg, resolvePreset).keyframes),
    ).toBe(true);
    expect(
      hasPerspectiveTransform(compile(scaleCfg, resolvePreset).keyframes),
    ).toBe(false);
    expect(hasPerspectiveTransform([])).toBe(false);
    expect(
      hasPerspectiveTransform([{ offset: 0, transform: "translate(1px)" }]),
    ).toBe(false);
  });
});

describe("resolveOrigins — precedence (Rule N > hinge > tilt centre > SVG centre > HTML default)", () => {
  it("no origin, no tilt, no transform: nothing decided", () => {
    const r = resolveOrigins(compile(fadeCfg, resolvePreset));
    expect(r.origin).toBeUndefined();
    expect(r.svgOrigin).toBeUndefined();
  });

  it("transform without tilt or origin: SVG centre only", () => {
    const r = resolveOrigins(compile(scaleCfg, resolvePreset));
    expect(r.origin).toBeUndefined();
    expect(r.svgOrigin).toBe("center");
  });

  it("tilt without origin: centre on both", () => {
    const r = resolveOrigins(compile(tiltCfg, resolvePreset));
    expect(r.origin).toBe("center");
    expect(r.svgOrigin).toBe("center");
  });

  it("page-turn hinge beats the tilt centre", () => {
    const left = resolveOrigins(
      compile({ preset: "page-turn" }, resolvePreset),
    );
    expect(left.origin).toBe("left center");
    expect(left.svgOrigin).toBe("left center");
    const right = resolveOrigins(
      compile({ preset: "page-turn", direction: "right" }, resolvePreset),
    );
    expect(right.origin).toBe("right center");
    expect(right.svgOrigin).toBe("right center");
  });

  it("explicit Rule N origin beats the hinge, the tilt centre, and the SVG centre", () => {
    const hinge = resolveOrigins(
      compile({ preset: "page-turn", origin: "10px 20px" }, resolvePreset),
    );
    expect(hinge.origin).toBe("10px 20px");
    expect(hinge.svgOrigin).toBe("10px 20px");
    const tilt = resolveOrigins(
      compile({ ...tiltCfg, origin: "50% 0%" }, resolvePreset),
    );
    expect(tilt.origin).toBe("50% 0%");
    expect(tilt.svgOrigin).toBe("50% 0%");
    const scale = resolveOrigins(
      compile({ ...scaleCfg, origin: "left top" }, resolvePreset),
    );
    expect(scale.origin).toBe("left top");
    expect(scale.svgOrigin).toBe("left top");
  });

  it("explicit origin on a non-transform animation: main origin only, no SVG origin", () => {
    const r = resolveOrigins(
      compile({ ...fadeCfg, origin: "50% 0%" }, resolvePreset),
    );
    expect(r.origin).toBe("50% 0%");
    expect(r.svgOrigin).toBeUndefined();
  });

  it("is deterministic: same compiled object, same decision", () => {
    const c = compile({ preset: "page-turn" }, resolvePreset);
    expect(resolveOrigins(c)).toEqual(resolveOrigins(c));
  });
});

describe("applyTargetEffect — inline application", () => {
  it("HTML + scale: nothing set (HTML defaults are sane)", () => {
    const el = html(`<div></div>`);
    const { restore } = applyTargetEffect(
      el,
      compile(scaleCfg, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
    restore();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });

  it("HTML + tilt: centre origin, restored to the author's value", () => {
    const el = html(`<div></div>`);
    styleOf(el).setProperty("transform-origin", "0 0");
    const { restore } = applyTargetEffect(
      el,
      compile(tiltCfg, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("center");
    restore();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("0 0");
  });

  it("HTML + page-turn: left hinge; explicit origin wins", () => {
    const el = html(`<div></div>`);
    const { restore } = applyTargetEffect(
      el,
      compile({ preset: "page-turn" }, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe(
      "left center",
    );
    restore();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
    const el2 = html(`<div></div>`);
    applyTargetEffect(
      el2,
      compile({ preset: "page-turn", origin: "50% 0%" }, resolvePreset),
    );
    expect(styleOf(el2).getPropertyValue("transform-origin")).toBe("50% 0%");
  });

  it("HTML + fade with explicit origin: origin set, no fill-box", () => {
    const el = html(`<div></div>`);
    applyTargetEffect(
      el,
      compile({ ...fadeCfg, origin: "left top" }, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("left top");
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
  });

  it("SVG + scale: fill-box + centre", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    const { restore } = applyTargetEffect(
      el,
      compile(scaleCfg, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("fill-box");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("center");
    restore();
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });

  it("SVG + scale with explicit origin: fill-box kept, explicit origin wins", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    applyTargetEffect(
      el,
      compile({ ...scaleCfg, origin: "left top" }, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("fill-box");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("left top");
  });

  it("SVG + fade: nothing set", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    applyTargetEffect(el, compile(fadeCfg, resolvePreset));
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });

  it("SVG + fade with explicit origin: origin set, no fill-box", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    applyTargetEffect(
      el,
      compile({ ...fadeCfg, origin: "50% 0%" }, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("50% 0%");
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
  });
});

describe("applyTargetEffect — dash-length (§11)", () => {
  it("measures once, sets dasharray, resolves every length keyframe", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    const measure = vi.fn(() => 120);
    (el as unknown as { getTotalLength: () => number }).getTotalLength =
      measure;
    const { keyframes, restore } = applyTargetEffect(
      el,
      compile({ preset: "draw-in" }, resolvePreset),
    );
    expect(measure).toHaveBeenCalledTimes(1);
    expect(styleOf(el).getPropertyValue("stroke-dasharray")).toBe("120");
    const dash = keyframes.map(
      (kf) => (kf as unknown as Record<string, unknown>).strokeDashoffset,
    );
    expect(dash).not.toContain("length");
    expect(dash).toContain(120);
    restore();
    expect(styleOf(el).getPropertyValue("stroke-dasharray")).toBe("");
  });

  it("non-geometry target: the §11 error, not a silent zero", () => {
    const el = html(`<div></div>`);
    expect(() =>
      applyTargetEffect(el, compile({ preset: "draw-in" }, resolvePreset)),
    ).toThrow(/draw-in needs a path/);
  });

  it("no dashoffset: no measurement, no dasharray", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    const measure = vi.fn(() => 120);
    (el as unknown as { getTotalLength: () => number }).getTotalLength =
      measure;
    applyTargetEffect(el, compile(scaleCfg, resolvePreset));
    expect(measure).not.toHaveBeenCalled();
    expect(styleOf(el).getPropertyValue("stroke-dasharray")).toBe("");
  });
});

describe("applyTargetEffect — restore idempotence", () => {
  it("double restore is the same as one restore", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    styleOf(el).setProperty("transform-origin", "0 0");
    const { restore } = applyTargetEffect(
      el,
      compile(scaleCfg, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("center");
    restore();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("0 0");
    restore();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("0 0");
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
  });

  it("restore is safe after the element is removed", () => {
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`).firstElementChild!;
    const { restore } = applyTargetEffect(
      el,
      compile(scaleCfg, resolvePreset),
    );
    el.remove();
    expect(() => restore()).not.toThrow();
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });

  it("restore touches only what the module set", () => {
    const el = html(`<div></div>`);
    styleOf(el).setProperty("transform", "translateX(5px)");
    styleOf(el).setProperty("opacity", "0.5");
    const { restore } = applyTargetEffect(
      el,
      compile(tiltCfg, resolvePreset),
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("center");
    restore();
    expect(styleOf(el).getPropertyValue("transform")).toBe(
      "translateX(5px)",
    );
    expect(styleOf(el).getPropertyValue("opacity")).toBe("0.5");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });
});

describe("applyTargetEffect — frozen keyframe (#144 coverflow freeze)", () => {
  const frozenTilt = {
    transform:
      "perspective(1000px) translate3d(-55px, 0px, -70px) rotateX(0deg) rotateY(22.5deg) scale(0.94)",
    opacity: 0.86,
  };

  it("writes the frozen transform/opacity and the tilt centre origin", () => {
    const el = html(`<div></div>`);
    const { restore } = applyTargetEffect(
      el,
      { keyframes: [frozenTilt] },
      frozenTilt,
    );
    expect(styleOf(el).getPropertyValue("transform")).toBe(
      frozenTilt.transform,
    );
    expect(styleOf(el).getPropertyValue("opacity")).toBe("0.86");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("center");
    restore();
    expect(styleOf(el).getPropertyValue("transform")).toBe("");
    expect(styleOf(el).getPropertyValue("opacity")).toBe("");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });

  it("restore returns the author's inline transform/opacity/origin, twice is once", () => {
    const el = html(`<div></div>`);
    styleOf(el).setProperty("transform", "translateX(5px)");
    styleOf(el).setProperty("opacity", "0.5");
    styleOf(el).setProperty("transform-origin", "0 0");
    const { restore } = applyTargetEffect(
      el,
      { keyframes: [frozenTilt] },
      frozenTilt,
    );
    restore();
    restore();
    expect(styleOf(el).getPropertyValue("transform")).toBe(
      "translateX(5px)",
    );
    expect(styleOf(el).getPropertyValue("opacity")).toBe("0.5");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("0 0");
  });

  it("flat frozen keyframe (no perspective): no origin decided or set", () => {
    const el = html(`<div></div>`);
    const frozen = { transform: "translate(110px, 0px) scale(0.88)", opacity: 0.72 };
    const { restore } = applyTargetEffect(
      el,
      { keyframes: [frozen] },
      frozen,
    );
    expect(styleOf(el).getPropertyValue("transform")).toBe(frozen.transform);
    expect(styleOf(el).getPropertyValue("opacity")).toBe("0.72");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
    restore();
    expect(styleOf(el).getPropertyValue("transform")).toBe("");
    expect(styleOf(el).getPropertyValue("opacity")).toBe("");
  });

  it("explicit origin in the compiled decision beats the tilt centre when frozen", () => {
    const el = html(`<div></div>`);
    applyTargetEffect(
      el,
      { keyframes: [frozenTilt], origin: "left center" },
      frozenTilt,
    );
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe(
      "left center",
    );
  });

  it("frozen restore is safe after the element is removed", () => {
    const el = html(`<div></div>`);
    const { restore } = applyTargetEffect(
      el,
      { keyframes: [frozenTilt] },
      frozenTilt,
    );
    el.remove();
    expect(() => restore()).not.toThrow();
    expect(styleOf(el).getPropertyValue("transform")).toBe("");
    expect(styleOf(el).getPropertyValue("opacity")).toBe("");
  });

  it("without a frozen keyframe, restore never touches transform/opacity", () => {
    const el = html(`<div></div>`);
    styleOf(el).setProperty("transform", "translateX(5px)");
    const { restore } = applyTargetEffect(
      el,
      compile(tiltCfg, resolvePreset),
    );
    // The host changes its own inline styles mid-run; restore must
    // not clobber them back to the pre-run snapshot.
    styleOf(el).setProperty("transform", "translateX(9px)");
    styleOf(el).setProperty("opacity", "0.25");
    restore();
    expect(styleOf(el).getPropertyValue("transform")).toBe(
      "translateX(9px)",
    );
    expect(styleOf(el).getPropertyValue("opacity")).toBe("0.25");
  });
});

describe("WAAPI / CSS cross-path equivalence (#118, #143)", () => {
  it("page-turn hinge agrees: animin() inline, scan() class rule, scan() inline", () => {
    const js = html(`<div></div>`);
    animin(js, { preset: "page-turn" });
    expect(styleOf(js).getPropertyValue("transform-origin")).toBe(
      "left center",
    );
    const cls = html(`<div class="an-page-turn"></div>`);
    scan();
    expect(sheet()).toContain("transform-origin:left center");
    // The class spelling leans on the rule, not inline styles.
    expect(styleOf(cls).getPropertyValue("transform-origin")).toBe("");
    const attr = html(
      `<div data-animin="page-turn" data-animin-direction="right"></div>`,
    ) as HTMLElement;
    scan();
    expect(styleOf(attr).getPropertyValue("transform-origin")).toBe(
      "right center",
    );
    expect(sheet()).toContain("transform-origin:right center");
  });

  it("SVG scale agrees: animin() inline and scan() inline + SVG rule", () => {
    const js = html(`<svg><path d="M0 0h10v10H0z"/></svg>`)
      .firstElementChild!;
    animin(js, scaleCfg);
    expect(styleOf(js).getPropertyValue("transform-box")).toBe("fill-box");
    expect(styleOf(js).getPropertyValue("transform-origin")).toBe("center");
    const attr = html(
      `<svg><path data-animin="zoom-in" d="M0 0h10v10H0z"/></svg>`,
    ).firstElementChild!;
    scan();
    expect(styleOf(attr).getPropertyValue("transform-box")).toBe("fill-box");
    expect(styleOf(attr).getPropertyValue("transform-origin")).toBe("center");
  });

  it("explicit origin agrees across both paths", () => {
    const js = html(`<div></div>`);
    animin(js, { ...scaleCfg, origin: "left top" });
    expect(styleOf(js).getPropertyValue("transform-origin")).toBe("left top");
    const attr = html(
      `<div data-animin="zoom-in" data-animin-origin="left top"></div>`,
    );
    scan();
    expect(styleOf(attr).getPropertyValue("transform-origin")).toBe(
      "left top",
    );
  });

  it("SVG tilt degrades to opacity-only on the WAAPI path, with no origin set", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = html(`<svg><path d="M0 0h10v10H0z"/></svg>`)
      .firstElementChild!;
    animin(el, tiltCfg);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("tilt is not supported on SVG"),
    );
    // Degraded keyframes carry no transform, so no fill-box/origin.
    expect(styleOf(el).getPropertyValue("transform-box")).toBe("");
    expect(styleOf(el).getPropertyValue("transform-origin")).toBe("");
  });
});
