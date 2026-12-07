// @vitest-environment jsdom
// Attribute + CSS surface tests (spec §10, §4.3, §12).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`) records
// every `animate()` call, a fake `IntersectionObserver` (jsdom 29 has
// none) delivers fabricated entries, and `matchMedia` is stubbed for
// the reduced-motion rows. The CSS path is asserted through the
// generated `<style>` element's text and the element's class list —
// never through how motion looks. The equivalence rule (§10.2) is
// pinned both at compile level (attribute config vs JS config →
// identical name / keyframes / timing / cssText) and at runtime (the
// class scan() applies names the same keyframes `animin()` plays).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  animin,
  clearCompileCache,
  compile,
  resolvePreset,
  scan,
} from "../src/index";
import { parseAttributes } from "../src/scan";
import type { AnimationConfig } from "../src/index";
// Side-effect import: presets must be registered in this worker before
// any preset name resolves (step 9 — core alone resolves no names).
import "../src/presets/index";
import {
  animateCalls,
  installWaapi,
  resetWaapi,
  type FakeAnimation,
} from "./waapi";

function html(s: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = s;
  const el = wrap.firstElementChild!;
  document.body.appendChild(el);
  return el;
}

const sheet = (): string =>
  document.querySelector("style[data-animin]")?.textContent ?? "";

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

// Fake IntersectionObserver: captures its instances, records observe /
// disconnect, and lets a test deliver fabricated entries.
class FakeIO {
  static instances: FakeIO[] = [];
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit;
  observed: Element[] = [];
  disconnected = false;

  constructor(
    cb: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.callback = cb;
    this.options = options ?? {};
    FakeIO.instances.push(this);
  }

  observe(el: Element): void {
    this.observed.push(el);
  }

  unobserve(el: Element): void {
    this.observed = this.observed.filter((e) => e !== el);
  }

  disconnect(): void {
    this.disconnected = true;
    this.observed = [];
  }

  /** Deliver fabricated entries as if the platform had computed them. */
  fire(entries: Array<{ target: Element; isIntersecting: boolean }>): void {
    this.callback(
      entries as unknown as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  document.body.innerHTML = "";
  document
    .querySelectorAll("style[data-animin]")
    .forEach((s) => s.remove());
  clearCompileCache();
  resetWaapi();
  installWaapi();
  FakeIO.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIO);
  warnSpy.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The attribute config and the JS config must compile identically. */
function equiv(attrs: string, js: AnimationConfig): void {
  const el = html(`<div ${attrs}></div>`);
  const parsed = parseAttributes(el);
  expect(parsed.errors).toEqual([]);
  const a = compile(parsed.config, resolvePreset);
  const b = compile(js, resolvePreset);
  expect(a.name).toBe(b.name);
  expect(a.keyframes).toEqual(b.keyframes);
  expect(a.timing).toEqual(b.timing);
  expect(a.cssText).toBe(b.cssText);
}

describe("parseAttributes — the §10.2 mapping", () => {
  it("parses the §10.2 example one-to-one", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="in-view" ` +
        `data-animin-duration="600" data-animin-delay="100" ` +
        `data-animin-easing="smooth" data-animin-distance="32" ` +
        `data-animin-stagger="80" data-animin-once="true"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual({
      preset: "fade-up",
      trigger: { type: "in-view", once: true },
      duration: 600,
      delay: 100,
      easing: "smooth",
      distance: 32,
    });
    expect(parsed.stagger).toEqual({ gap: 80 });
  });

  it("maps kebab-case suffixes to camelCase fields", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="in-view" ` +
        `data-animin-root-margin="10px" data-animin-threshold="0.5" ` +
        `data-animin-reduced-motion="instant" ` +
        `data-animin-origin="50% 100%" data-animin-mode="out" ` +
        `data-animin-interrupt="finish" data-animin-stagger-from="center"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual({
      preset: "fade-up",
      trigger: { type: "in-view", rootMargin: "10px", threshold: 0.5 },
      reducedMotion: "instant",
      origin: "50% 100%",
      mode: "out",
      interrupt: "finish",
    });
    expect(parsed.stagger).toEqual({ from: "center" });
  });

  it("parses booleans and numbers, keeps time strings and enums as strings", () => {
    const el = html(
      `<div data-animin="pulse" data-animin-iterations="infinite" ` +
        `data-animin-delay="0.6s" data-animin-duration="600ms" ` +
        `data-animin-direction="reverse" data-animin-trigger="hover" ` +
        `data-animin-reverse="false"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual({
      preset: "pulse",
      iterations: "infinite",
      delay: "0.6s",
      duration: "600ms",
      direction: "reverse",
      trigger: { type: "hover", reverse: false },
    });
  });

  it("parses custom effects from JSON (data-animin-effects)", () => {
    const el = html(
      `<div data-animin="custom" data-animin-effects='[{"name":"opacity","from":0,"to":1}]'></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual({
      preset: "custom",
      effects: [{ name: "opacity", from: 0, to: 1 }],
    });
  });

  it("reports bad effects JSON as an effects error, not a throw", () => {
    const el = html(
      `<div data-animin="custom" data-animin-effects='[{"name":oops}]'></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.errors[0].field).toBe("effects");
  });

  it("reports an unknown attribute as a validation error (Rule D)", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-durration="600"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.errors.map((e) => e.field)).toContain("durration");
  });

  it("reports trigger params without a trigger (load takes none)", () => {
    const el = html(`<div data-animin="fade-up" data-animin-once="true"></div>`);
    const parsed = parseAttributes(el);
    expect(parsed.errors.length).toBeGreaterThan(0);
  });

  it("reports custom without effects (unknown preset)", () => {
    const el = html(`<div data-animin="custom"></div>`);
    const parsed = parseAttributes(el);
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.errors[0].code).toBe("ANIMIN_UNKNOWN_PRESET");
  });

  it("folds the event trigger's name into the trigger object", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="event" data-animin-name="go"></div>`,
    );
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config.trigger).toEqual({ type: "event", name: "go" });
  });
});

describe("equivalence — attribute set ≡ JS config (§10.2)", () => {
  it("fade-up with defaults", () => {
    equiv(`data-animin="fade-up"`, { preset: "fade-up" });
  });

  it("fade-up with timing and distance overrides", () => {
    equiv(
      `data-animin="fade-up" data-animin-duration="800" data-animin-delay="100" data-animin-easing="ease-out" data-animin-distance="32"`,
      {
        preset: "fade-up",
        duration: 800,
        delay: 100,
        easing: "ease-out",
        distance: 32,
      },
    );
  });

  it("zoom-in inverted by mode: out (Rule M)", () => {
    equiv(`data-animin="zoom-in" data-animin-mode="out"`, {
      preset: "zoom-in",
      mode: "out",
    });
  });

  it("custom effects", () => {
    equiv(
      `data-animin="custom" data-animin-effects='[{"name":"opacity","from":0,"to":1}]'`,
      { effects: [{ name: "opacity", from: 0, to: 1 }] },
    );
  });

  it("explicit origin (Rule N)", () => {
    equiv(`data-animin="fade-up" data-animin-origin="50% 100%"`, {
      preset: "fade-up",
      origin: "50% 100%",
    });
  });

  it("wipe-in with an edge direction", () => {
    equiv(`data-animin="wipe-in" data-animin-direction="left"`, {
      preset: "wipe-in",
      direction: "left",
    });
  });
});

describe("scan() — the CSS path", () => {
  it("wires a load element: class, keyframes, variables, wired mark", () => {
    const el = html(`<div data-animin="fade-up"></div>`);
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    expect(el.classList.contains(compiled.name)).toBe(true);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
    expect(sheet()).toContain(`@keyframes ${compiled.name}{`);
    expect(sheet()).toContain(`.${compiled.name}{animation-name:${compiled.name}`);
    expect((el as HTMLElement).style.getPropertyValue("--an-duration")).toBe(
      "600ms",
    );
    expect(animateCalls).toHaveLength(0);
  });

  it("the applied class names the same keyframes animin() plays", () => {
    const el = html(`<div data-animin="fade-up"></div>`);
    scan();
    const played = animin(el, { preset: "fade-up" });
    void played;
    const call = animateCalls.find((c) => c.target === el)!;
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    expect(call.keyframes).toEqual(compiled.keyframes);
    expect(el.classList.contains(compiled.name)).toBe(true);
  });

  it("re-scanning is safe: no duplicate rules, no duplicate observers", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="in-view"></div>`,
    );
    scan();
    const first = sheet();
    scan();
    expect(sheet()).toBe(first);
    expect(FakeIO.instances).toHaveLength(1);
    expect(FakeIO.instances[0].observed).toEqual([el]);
  });

  it("warns naming element + attribute and leaves a bad element unwired", () => {
    const el = html(`<div data-animin="fade-up" data-animin-duration="-200"></div>`);
    scan();
    expect(warnSpy).toHaveBeenCalled();
    const msg = warnSpy.mock.calls.map((c) => String(c[0])).join(" ");
    expect(msg).toContain("div");
    expect(msg).toContain("data-animin-duration");
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    expect(el.className).toBe("");
  });

  it("warns and skips an unknown preset, then wires it once fixed", () => {
    const el = html(`<div data-animin="fade-upp"></div>`);
    scan();
    expect(warnSpy).toHaveBeenCalled();
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    el.setAttribute("data-animin", "fade-up");
    warnSpy.mockClear();
    scan();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
  });

  it("in-view once:true fires on entry and disconnects", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="in-view"></div>`,
    );
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    expect(el.classList.contains(compiled.name)).toBe(false);
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(el.classList.contains(compiled.name)).toBe(true);
    expect(FakeIO.instances[0].disconnected).toBe(true);
  });

  it("in-view once:false removes the class on exit and re-adds on re-entry", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="in-view" data-animin-once="false"></div>`,
    );
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    const io = FakeIO.instances[0];
    io.fire([{ target: el, isIntersecting: true }]);
    expect(el.classList.contains(compiled.name)).toBe(true);
    io.fire([{ target: el, isIntersecting: false }]);
    expect(el.classList.contains(compiled.name)).toBe(false);
    io.fire([{ target: el, isIntersecting: true }]);
    expect(el.classList.contains(compiled.name)).toBe(true);
    expect(io.disconnected).toBe(false);
  });

  it("click adds the class, and a second click restarts it", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="click"></div>`,
    );
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    expect(el.classList.contains(compiled.name)).toBe(false);
    el.dispatchEvent(new Event("click"));
    expect(el.classList.contains(compiled.name)).toBe(true);
    el.dispatchEvent(new Event("click"));
    expect(el.classList.contains(compiled.name)).toBe(true);
  });

  it("origin: HTML gets only the explicit origin; SVG gets fill-box + origin", () => {
    const div = html(
      `<div data-animin="zoom-in" data-animin-origin="left top"></div>`,
    );
    const svg = html(
      `<svg><path data-animin="zoom-in" d="M0 0h10v10H0z"/></svg>`,
    );
    const path = svg.querySelector("path")!;
    const svgOrigin = html(
      `<svg><path data-animin="zoom-in" data-animin-origin="50% 100%" d="M0 0h10v10H0z"/></svg>`,
    ).querySelector("path")!;
    scan();
    const ds = (div as HTMLElement).style;
    expect(ds.getPropertyValue("transform-origin")).toBe("left top");
    expect(ds.getPropertyValue("transform-box")).toBe("");
    const ps = (path as unknown as HTMLElement).style;
    expect(ps.getPropertyValue("transform-box")).toBe("fill-box");
    expect(ps.getPropertyValue("transform-origin")).toBe("center");
    const os = (svgOrigin as unknown as HTMLElement).style;
    expect(os.getPropertyValue("transform-box")).toBe("fill-box");
    expect(os.getPropertyValue("transform-origin")).toBe("50% 100%");
  });

  it("stagger groups identical configs in document order", () => {
    const a = html(`<div data-animin="fade-up" data-animin-stagger="80"></div>`);
    const b = html(`<div data-animin="fade-up" data-animin-stagger="80"></div>`);
    const c = html(`<div data-animin="fade-up" data-animin-stagger="80"></div>`);
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    for (const el of [a, b, c]) {
      expect(el.classList.contains(compiled.name)).toBe(true);
    }
    const delay = (el: Element): string =>
      (el as HTMLElement).style.getPropertyValue("--an-delay");
    expect(delay(a)).toBe("0ms");
    expect(delay(b)).toBe("80ms");
    expect(delay(c)).toBe("160ms");
  });

  it("stagger-from last reverses the offsets", () => {
    const a = html(
      `<div data-animin="fade-up" data-animin-stagger="80" data-animin-stagger-from="last"></div>`,
    );
    const b = html(
      `<div data-animin="fade-up" data-animin-stagger="80" data-animin-stagger-from="last"></div>`,
    );
    scan();
    const delay = (el: Element): string =>
      (el as HTMLElement).style.getPropertyValue("--an-delay");
    expect(delay(a)).toBe("80ms");
    expect(delay(b)).toBe("0ms");
  });

  it("scan(root) wires only under root, including root itself", () => {
    const outer = html(`<div data-animin="fade-up"></div>`);
    const root = html(
      `<section data-animin="fade-up"><div data-animin="fade-up"></div></section>`,
    );
    const inner = root.querySelector("div")!;
    scan(root);
    expect(outer.hasAttribute("data-animin-wired")).toBe(false);
    expect(root.hasAttribute("data-animin-wired")).toBe(true);
    expect(inner.hasAttribute("data-animin-wired")).toBe(true);
  });
});

describe("scan() — WAAPI-routed surfaces", () => {
  it("draw-in goes through animin() (runtime length), not a class", () => {
    const svg = html(
      `<svg><path data-animin="draw-in" d="M0 0h10v10H0z"/></svg>`,
    );
    const path = svg.querySelector("path")!;
    (path as unknown as { getTotalLength: () => number }).getTotalLength =
      () => 320;
    scan();
    expect(path.classList.length).toBe(0);
    const call = animateCalls.find((c) => c.target === path);
    expect(call).toBeDefined();
    expect(call!.keyframes[0].strokeDashoffset).toBe(320);
    expect(call!.keyframes[1].strokeDashoffset).toBe(0);
  });

  it("assemble expands over the container's children via animin()", () => {
    const box = html(
      `<div data-animin="assemble"><span></span><span></span></div>`,
    );
    scan();
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls.map((c) => c.target)).toEqual([
      box.children[0],
      box.children[1],
    ]);
  });

  it("hover fires on pointerenter through the WAAPI path", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="hover"></div>`,
    );
    scan();
    // Created paused at setup (one animate() call); the trigger starts it.
    expect(animateCalls).toHaveLength(1);
    const anim = animateCalls[0].anim as unknown as FakeAnimation;
    expect(anim.playState).toBe("paused");
    el.dispatchEvent(new Event("pointerenter"));
    expect(anim.calls).toContain("play");
    expect(anim.playState).toBe("running");
    expect(animateCalls).toHaveLength(1);
  });

  it("event fires on the named CustomEvent", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="event" data-animin-name="go"></div>`,
    );
    scan();
    // Created paused at setup; the event starts it.
    expect(animateCalls).toHaveLength(1);
    const anim = animateCalls[0].anim as unknown as FakeAnimation;
    expect(anim.playState).toBe("paused");
    el.dispatchEvent(new CustomEvent("go"));
    expect(anim.calls).toContain("play");
    expect(anim.playState).toBe("running");
  });

  it("manual creates a paused animation and never fires", () => {
    const el = html(
      `<div data-animin="fade-up" data-animin-trigger="manual"></div>`,
    );
    scan();
    expect(animateCalls).toHaveLength(1);
    const anim = animateCalls[0].anim as unknown as FakeAnimation;
    expect(anim.playState).toBe("paused");
    expect(anim.calls).toContain("pause");
  });

  it("draw-in on a non-geometry element warns instead of throwing", () => {
    const el = html(`<div data-animin="draw-in"></div>`);
    expect(() => scan()).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
  });
});

describe("scan() — preset classes (§10.3)", () => {
  it("injects the preset class rule with defaults", () => {
    const el = html(`<div class="an-fade-up"></div>`);
    scan();
    const compiled = compile({ preset: "fade-up" }, resolvePreset);
    expect(sheet()).toContain(`.an-fade-up{animation-name:${compiled.name}`);
    expect(sheet()).toContain(`@keyframes ${compiled.name}{`);
    expect(el.hasAttribute("data-animin-wired")).toBe(false);
    expect(animateCalls).toHaveLength(0);
  });

  it("a bare .an-draw-in class goes through animin()", () => {
    const svg = html(`<svg><path class="an-draw-in" d="M0 0h10v10H0z"/></svg>`);
    const path = svg.querySelector("path")!;
    (path as unknown as { getTotalLength: () => number }).getTotalLength =
      () => 100;
    scan();
    expect(animateCalls.find((c) => c.target === path)).toBeDefined();
    expect(path.hasAttribute("data-animin-wired")).toBe(true);
  });

  it("an unknown .an-* class is ignored", () => {
    html(`<div class="an-nope"></div>`);
    scan();
    expect(sheet()).toBe("");
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe("scan() — reduced motion, declarative path (§12)", () => {
  it("preference on at scan time: the injected keyframes are degraded, no media block", () => {
    setReducedMotion(true);
    html(`<div data-animin="fade-up"></div>`);
    scan();
    const text = sheet();
    expect(text).not.toContain("@media");
    expect(text).not.toContain("translate");
    expect(text).toContain("opacity");
    expect(text).toContain("animation-duration:var(--an-duration,200ms)");
  });

  it("preference off at scan time: a media variant ships with !important overrides", () => {
    setReducedMotion(false);
    html(`<div data-animin="fade-up"></div>`);
    scan();
    const text = sheet();
    const base = compile({ preset: "fade-up" }, resolvePreset);
    const rm = compile({ preset: "fade-up" }, resolvePreset, true);
    expect(rm.name).not.toBe(base.name);
    expect(text).toContain("@media (prefers-reduced-motion: reduce){");
    expect(text).toContain(`animation-name:${rm.name}`);
    expect(text).toContain("!important");
    expect(text).toContain(`@keyframes ${rm.name}{`);
  });

  it("reducedMotion off opts out of the media variant", () => {
    setReducedMotion(false);
    html(
      `<div data-animin="fade-up" data-animin-reduced-motion="off"></div>`,
    );
    scan();
    expect(sheet()).not.toContain("@media");
  });
});

describe("scan() — custom is a documented escape hatch (§10.2)", () => {
  it("custom effects wire through the CSS path and match the JS config", () => {
    const el = html(
      `<div data-animin="custom" data-animin-effects='[{"name":"opacity","from":0,"to":1}]' data-animin-duration="800"></div>`,
    );
    scan();
    const compiled = compile(
      { effects: [{ name: "opacity", from: 0, to: 1 }], duration: 800 },
      resolvePreset,
    );
    expect(el.classList.contains(compiled.name)).toBe(true);
    expect(el.hasAttribute("data-animin-wired")).toBe(true);
  });
});

describe("scan() — per-keyframe easing on the CSS path (§4.3, #94)", () => {
  it("the class rule is linear; the easing lives in the keyframe blocks", () => {
    const el = html(`<div data-animin="zoom-in"></div>`);
    scan();
    const compiled = compile({ preset: "zoom-in" }, resolvePreset);
    // The injected rule is exactly the compiled cssText — the
    // per-keyframe timing functions ride inside it.
    expect(sheet()).toContain(compiled.cssText);
    // The animation-level timing function is linear in the class rule
    // (and in the reduced-motion variant): a non-linear function here
    // would warp the offset-defined beats. The old class-rule form —
    // `animation-timing-function:var(--an-easing,…);` — is gone; the
    // var now appears only inside the keyframe blocks, where the
    // declaration ends with `)}` instead of `);`.
    expect(sheet()).toContain("animation-timing-function:linear;");
    expect(sheet()).not.toContain(
      "animation-timing-function:var(--an-easing,cubic-bezier(0.22, 1, 0.36, 1));",
    );
  });
});
