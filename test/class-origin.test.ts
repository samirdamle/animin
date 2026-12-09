// @vitest-environment jsdom
// Class-spelling origin tests (#118).
//
// `.an-page-turn` rotated around centre: the generated class rule
// carried no `transform-origin`, while JS/`data-animin` set the hinge
// inline. The same path dropped the §11 SVG fill-box/centre origin
// for every transform preset. These tests pin the generated
// stylesheet text (jsdom pins wiring, not paint — Chromium verifies
// the computed origin separately): the class rule carries the
// compiled origin, transform presets carry an SVG-scoped fill-box
// rule, and an audit over all 26 presets proves no other `.an-*`
// class drops an origin.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCompileCache,
  compile,
  PRESET_NAMES,
  resolvePreset,
  scan,
} from "../src/index";
import "../src/presets/index";
import { installWaapi, resetWaapi } from "./waapi";

function html(s: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = s;
  const el = wrap.firstElementChild!;
  document.body.appendChild(el);
  return el;
}

const sheet = (): string =>
  document.querySelector("style[data-animin]")?.textContent ?? "";

/** Body of the first rule for an exact selector, or undefined. */
function ruleBody(selector: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\{([^}]*)\\}`).exec(sheet())?.[1];
}

function resetDom(): void {
  document.body.innerHTML = "";
  document
    .querySelectorAll("style[data-animin]")
    .forEach((s) => s.remove());
  clearCompileCache();
}

const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  resetDom();
  resetWaapi();
  installWaapi();
  warnSpy.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe(".an-page-turn hinge origin (#118)", () => {
  it("class rule carries the left hinge, matching the JS compile", () => {
    const el = html(`<div class="an-page-turn"></div>`) as HTMLElement;
    scan();
    const compiled = compile({ preset: "page-turn" }, resolvePreset);
    expect(compiled.origin).toBe("left center");
    const body = ruleBody(".an-page-turn");
    expect(body).toContain(`animation-name:${compiled.name}`);
    expect(body).toContain("transform-origin:left center");
    // The rule carries it — no inline style is leaned on.
    expect(el.style.getPropertyValue("transform-origin")).toBe("");
    // SVG spelling of the same class hinges against the shape.
    expect(sheet()).toContain(
      "svg .an-page-turn,svg.an-page-turn{" +
        "transform-box:fill-box;transform-origin:left center}",
    );
  });

  it("right hinge via attributes matches the JS compile origin", () => {
    const el = html(
      `<div data-animin="page-turn" data-animin-direction="right"></div>`,
    ) as HTMLElement;
    scan();
    const compiled = compile(
      { preset: "page-turn", direction: "right" },
      resolvePreset,
    );
    expect(compiled.origin).toBe("right center");
    expect(ruleBody(`.${compiled.name}`)).toContain(
      "transform-origin:right center",
    );
    expect(el.style.getPropertyValue("transform-origin")).toBe(
      "right center",
    );
  });

  it("explicit origin overrides the hinge in the generated rule", () => {
    html(
      `<div data-animin="page-turn" data-animin-origin="50% 0%"></div>`,
    );
    scan();
    const compiled = compile(
      { preset: "page-turn", origin: "50% 0%" },
      resolvePreset,
    );
    const body = ruleBody(`.${compiled.name}`);
    expect(body).toContain("transform-origin:50% 0%");
    expect(body).not.toContain("left center");
  });

  it("scan does not overwrite an author's inline origin on the class", () => {
    const el = html(
      `<div class="an-page-turn" style="transform-origin:50% 0%"></div>`,
    ) as HTMLElement;
    scan();
    // Inline style beats the generated rule in the cascade (Chromium
    // verifies the computed value); scan must leave it untouched.
    expect(el.style.getPropertyValue("transform-origin")).toBe("50% 0%");
    expect(ruleBody(".an-page-turn")).toContain(
      "transform-origin:left center",
    );
  });

  it("re-scanning does not duplicate the origin rules", () => {
    html(`<div class="an-page-turn"></div>`);
    scan();
    const once = sheet();
    scan();
    expect(sheet()).toBe(once);
    // Main rule + SVG rule, exactly once each.
    expect(sheet().match(/transform-origin:left center/g)).toHaveLength(2);
  });

  it("reduced-motion variant ships alongside the hinge rule", () => {
    const stub = vi.fn((query: string) => ({
      matches: false,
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
    html(`<div class="an-page-turn"></div>`);
    scan();
    expect(sheet()).toContain("@media (prefers-reduced-motion: reduce){");
    expect(ruleBody(".an-page-turn")).toContain(
      "transform-origin:left center",
    );
  });
});

describe("SVG origin on the class path (§11, #118)", () => {
  it("transform preset class gets fill-box + centre for SVG only", () => {
    html(`<svg><path class="an-zoom-in" d="M0 0h10v10H0z"/></svg>`);
    scan();
    expect(sheet()).toContain(
      "svg .an-zoom-in,svg.an-zoom-in{" +
        "transform-box:fill-box;transform-origin:center}",
    );
    // HTML targets keep their sane default: no origin in the main rule.
    expect(ruleBody(".an-zoom-in")).not.toContain("transform-origin");
  });

  it("non-transform preset class gets no origin and no SVG rule", () => {
    html(`<div class="an-fade"></div>`);
    scan();
    expect(ruleBody(".an-fade")).not.toContain("transform-origin");
    expect(sheet()).not.toContain("svg .an-fade");
  });

  it("custom tilt via attributes gets the centre origin in its rule", () => {
    html(
      `<div data-animin="custom" data-animin-effects='[{"name":"tilt","from":{"y":-45},"to":{"y":0}}]'></div>`,
    );
    scan();
    const compiled = compile(
      { effects: [{ name: "tilt", from: { y: -45 }, to: { y: 0 } }] },
      resolvePreset,
    );
    expect(compiled.origin).toBeUndefined();
    expect(ruleBody(`.${compiled.name}`)).toContain(
      "transform-origin:center",
    );
  });

  it("explicit origin on a non-transform animation rides the rule, no SVG rule", () => {
    html(`<div data-animin="fade" data-animin-origin="left top"></div>`);
    scan();
    const compiled = compile(
      { preset: "fade", origin: "left top" },
      resolvePreset,
    );
    expect(ruleBody(`.${compiled.name}`)).toContain(
      "transform-origin:left top",
    );
    expect(sheet()).not.toContain(`svg .${compiled.name}`);
  });
});

describe("audit: every .an-* class origin (#118)", () => {
  it("all 24 stylesheet presets carry exactly the origin they compile to", () => {
    // draw-in / assemble go through animin() (§10.3), not a class rule.
    const classPresets = PRESET_NAMES.filter(
      (n) => n !== "draw-in" && n !== "assemble",
    );
    expect(classPresets).toHaveLength(24);
    for (const name of classPresets) {
      resetDom();
      html(`<div class="an-${name}"></div>`);
      scan();
      const compiled = compile({ preset: name }, resolvePreset);
      const body = ruleBody(`.an-${name}`);
      expect(body, name).toContain(`animation-name:${compiled.name}`);
      if (compiled.origin !== undefined) {
        expect(body, name).toContain(
          `transform-origin:${compiled.origin}`,
        );
      } else {
        // No compiled origin: HTML default stands (page-turn is the
        // only preset that declares one — pinned below).
        expect(body, name).not.toContain("transform-origin");
      }
      const hasTransform = compiled.keyframes.some(
        (kf) => "transform" in kf,
      );
      if (hasTransform) {
        expect(sheet(), name).toContain(
          `svg .an-${name},svg.an-${name}{transform-box:fill-box;` +
            `transform-origin:${compiled.origin ?? "center"}}`,
        );
      } else {
        expect(sheet(), name).not.toContain(`svg .an-${name}`);
      }
    }
  });

  it("page-turn is the only preset with a compiled origin", () => {
    const withOrigin = PRESET_NAMES.filter((n) => {
      if (n === "assemble") return false;
      return compile({ preset: n }, resolvePreset).origin !== undefined;
    });
    expect(withOrigin).toEqual(["page-turn"]);
  });

  it("compiled names stay byte-identical (origin fix is rule-only)", () => {
    const pins: Record<string, string> = {
      "page-turn": "an-1defab",
      "zoom-in": "an-734424",
      shake: "an-fc2906",
      spin: "an-d82091",
      bounce: "an-45ec7c",
    };
    for (const [name, hash] of Object.entries(pins)) {
      expect(compile({ preset: name }, resolvePreset).name, name).toBe(
        hash,
      );
    }
  });
});
