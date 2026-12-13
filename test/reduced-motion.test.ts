// @vitest-environment jsdom
// Reduced-motion tests (spec §12).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`) records
// every `animate()` call, and `matchMedia` is stubbed (jsdom 29 has
// none) so each row of the §12 table can be asserted — the degraded
// keyframes and timing that reach `animate()`, and that triggers still
// gate on their condition.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animin, sequence } from "../src/index";
// Side-effect import: the assemble tests expand through the `directional fade`
// preset, so the built-ins must be registered in this worker before
// they run (step 9 — core alone resolves no preset names).
import "../src/presets/index";
import {
  clearCompileCache,
  compile,
  prefersReducedMotion,
} from "../src/compile";
import {
  animateCalls,
  installWaapi,
  resetWaapi,
  type FakeAnimation,
} from "./waapi";

// Stub `matchMedia` so the probe sees the preference. `vi.stubGlobal`
// sets it on `globalThis` (which the library's bare `matchMedia` reads);
// it is set on `window` too, so the probe works whichever way the
// runtime resolves the global.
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

function div(id: string): HTMLDivElement {
  const el = document.createElement("div");
  el.id = id;
  document.body.appendChild(el);
  return el;
}

// Fake IntersectionObserver: captures its instances so tests can
// deliver fabricated entries (jsdom 29 has none).
class FakeIO {
  static instances: FakeIO[] = [];
  callback: IntersectionObserverCallback;
  observed: Element[] = [];
  disconnected = false;

  constructor(cb: IntersectionObserverCallback) {
    this.callback = cb;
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

  fire(entries: Array<{ target: Element; isIntersecting: boolean }>): void {
    this.callback(
      entries as unknown as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

const fadeUp = (extra?: Record<string, unknown>) => ({
  effects: [
    { name: "opacity", from: 0, to: 1 },
    { name: "translate", from: { x: 0, y: 24 }, to: { x: 0, y: 0 } },
  ],
  duration: 600,
  ...extra,
});

const spin = (extra?: Record<string, unknown>) => ({
  effects: [{ name: "rotate", from: 0, to: 360 }],
  duration: 2000,
  iterations: "infinite",
  ...extra,
});

function animOf(el: Element): FakeAnimation {
  return animateCalls.find((c) => c.target === el)!.anim;
}

beforeEach(() => {
  document.body.innerHTML = "";
  resetWaapi();
  installWaapi();
  clearCompileCache();
  FakeIO.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIO);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as unknown as Record<string, unknown>).matchMedia;
});

describe("prefersReducedMotion probe (§12, §9.4)", () => {
  it("is false when matchMedia is absent (jsdom has none)", () => {
    expect(prefersReducedMotion()).toBe(false);
  });

  it("is true when the query matches, false when it does not", () => {
    setReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    setReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("compile() degradation — auto / opacity (§12)", () => {
  it("drops every primitive except opacity, caps duration at 200, forces iterations 1", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ iterations: 3 }) as never);
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(c.timing.duration).toBe(200);
    expect(c.timing.iterations).toBe(1);
  });

  it("keeps a short duration as-is (min, not 200)", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ duration: 100 }) as never);
    expect(c.timing.duration).toBe(100);
    expect(c.timing.iterations).toBe(1);
  });

  it("does nothing when the user does not prefer reduced motion", () => {
    setReducedMotion(false);
    const c = compile(fadeUp({ iterations: 3 }) as never);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "translate(0px, 24px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(c.timing.duration).toBe(600);
    expect(c.timing.iterations).toBe(3);
  });

  it("does nothing when there is no matchMedia probe at all", () => {
    const c = compile(fadeUp({ iterations: 3 }) as never);
    expect(c.keyframes).toHaveLength(2);
    expect(c.keyframes[0]).toHaveProperty("transform");
    expect(c.timing.duration).toBe(600);
  });

  it("a non-opacity animation degrades to no keyframes (its end state is its natural state)", () => {
    setReducedMotion(true);
    const c = compile(spin() as never);
    expect(c.keyframes).toEqual([]);
    expect(c.timing.duration).toBe(200);
    expect(c.timing.iterations).toBe(1);
  });

  it("opacity mode is the same rule as auto", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ reducedMotion: "opacity" }) as never);
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(c.timing.duration).toBe(200);
    expect(c.timing.iterations).toBe(1);
  });

  it("a loop renders its end state statically: one capped pass, opacity stops kept", () => {
    setReducedMotion(true);
    const c = compile({
      effects: [
        {
          name: "opacity",
          keyframes: [1, 0.5, 1],
        },
      ],
      duration: 1200,
      iterations: "infinite",
    } as never);
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 1, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 0.5, opacity: 0.5, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(c.timing.duration).toBe(200);
    expect(c.timing.iterations).toBe(1);
  });

  it("degradation applies after Rule M inversion, so the end state is the effective one", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ mode: "out" }) as never);
    expect(c.keyframes).toEqual([
      { offset: 0, opacity: 1, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 0 },
    ]);
  });
});

describe("compile() degradation — instant (§12)", () => {
  it("jumps to the end state: [identity @ 0, end @ 1], duration 0, once", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ reducedMotion: "instant" }) as never);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "translate(0px, 0px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(c.timing.duration).toBe(0);
    expect(c.timing.iterations).toBe(1);
    expect(c.timing.direction).toBe("normal");
  });

  it("forces direction normal and fill forwards, or the run would land anywhere but the end state", () => {
    setReducedMotion(true);
    const c = compile(
      fadeUp({
        reducedMotion: "instant",
        direction: "reverse",
        fill: "none",
      }) as never,
    );
    expect(c.timing.direction).toBe("normal");
    expect(c.timing.fill).toBe("forwards");
    expect(c.keyframes[1]).toEqual({
      offset: 1,
      opacity: 1,
      transform: "translate(0px, 0px)",
    });
  });

  it("does nothing when the user does not prefer reduced motion", () => {
    setReducedMotion(false);
    const c = compile(fadeUp({ reducedMotion: "instant" }) as never);
    expect(c.timing.duration).toBe(600);
    expect(c.keyframes[0]).toEqual({
      offset: 0,
      opacity: 0,
      transform: "translate(0px, 24px)",
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  });

  it("draw-in degrades without the runtime length: no 'length' string survives", () => {
    setReducedMotion(true);
    const c = compile({
      effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
      duration: 1200,
      reducedMotion: "instant",
    } as never);
    expect(c.keyframes).toEqual([
      { offset: 0, strokeDashoffset: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, strokeDashoffset: 0 },
    ]);
    expect(JSON.stringify(c.keyframes)).not.toContain("length");
  });
});

describe("compile() degradation — off (§12)", () => {
  it("ignores the preference entirely and animates as configured", () => {
    setReducedMotion(true);
    const c = compile(fadeUp({ reducedMotion: "off", iterations: 3 }) as never);
    expect(c.keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "translate(0px, 24px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(c.timing.duration).toBe(600);
    expect(c.timing.iterations).toBe(3);
  });
});

describe("the preference is read per run, not at import time (§9.4)", () => {
  it("a mid-session toggle applies to the next compile", () => {
    setReducedMotion(false);
    const before = compile(fadeUp() as never);
    expect(before.keyframes[0]).toHaveProperty("transform");
    setReducedMotion(true);
    const after = compile(fadeUp() as never);
    expect(after.keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(after.name).not.toBe(before.name);
  });

  it("the same config compiled under the preference twice dedups to one object", () => {
    setReducedMotion(true);
    const a = compile(fadeUp() as never);
    const b = compile(fadeUp() as never);
    expect(b).toBe(a);
  });
});

describe("animin() under reduced motion (§12, §9.1)", () => {
  it("auto: the WAAPI call carries opacity-only keyframes, duration 200, once", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(el, fadeUp({ iterations: 3 }) as never);
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(animateCalls[0].options.duration).toBe(200);
    expect(animateCalls[0].options.iterations).toBe(1);
  });

  it("instant: the WAAPI call carries [identity, end] keyframes at duration 0", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(el, fadeUp({ reducedMotion: "instant" }) as never);
    expect(animateCalls[0].keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "translate(0px, 0px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(animateCalls[0].options.duration).toBe(0);
  });

  it("off: the WAAPI call is the full animation", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(el, fadeUp({ reducedMotion: "off" }) as never);
    expect(animateCalls[0].keyframes[0]).toHaveProperty("transform");
    expect(animateCalls[0].options.duration).toBe(600);
  });
});

describe("triggers still gate under reduced motion (§12)", () => {
  it("in-view + auto: nothing plays until the element enters view — then it fades in, ≤ 200 ms, without travelling", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(el, fadeUp({ trigger: { type: "in-view" } }) as never);
    const anim = animOf(el);
    expect(anim.calls).toContain("pause");
    expect(anim.calls).not.toContain("play");
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(anim.calls).toContain("play");
    expect(animateCalls[0].keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(animateCalls[0].options.duration).toBe(200);
  });

  it("in-view + instant: the element appears in its end state when it enters view", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(el, fadeUp({ reducedMotion: "instant", trigger: { type: "in-view" } }) as never);
    const anim = animOf(el);
    expect(anim.calls).not.toContain("play");
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(anim.calls).toContain("play");
    expect(animateCalls[0].keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "translate(0px, 0px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    expect(animateCalls[0].options.duration).toBe(0);
  });

  it("an event override can change the reduced-motion mode for that run only", () => {
    setReducedMotion(true);
    const el = div("a");
    animin(
      el,
      fadeUp({ trigger: { type: "event", name: "reveal" } }) as never,
    );
    el.dispatchEvent(
      new CustomEvent("reveal", {
        detail: { animin: { reducedMotion: "instant" } },
      }),
    );
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls[1].options.duration).toBe(0);
    expect(animateCalls[1].keyframes).toEqual([
      {
        offset: 0,
        opacity: 1,
        transform: "translate(0px, 0px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
  });
});

describe("sequence() under reduced motion (§12, §9.2)", () => {
  it("every step degrades by its own config", () => {
    setReducedMotion(true);
    const a = div("a");
    const b = div("b");
    sequence(
      [
        { target: "#a", config: fadeUp({ iterations: 3 }) as never },
        { target: "#b", config: fadeUp({ reducedMotion: "off" }) as never },
      ],
      { target: document.body } as never,
    );
    const byTarget = (id: string) =>
      animateCalls.find((c) => (c.target as Element).id === id)!;
    expect(byTarget("a").keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    expect(byTarget("a").options.duration).toBe(200);
    expect(byTarget("b").keyframes[0]).toHaveProperty("transform");
    expect(byTarget("b").options.duration).toBe(600);
  });
});

describe("assemble() under reduced motion (§12, §11)", () => {
  it("the parent's mode reaches the children: they fade in without travelling", () => {
    setReducedMotion(true);
    const wrap = div("wrap");
    wrap.innerHTML = "<span>one</span><span>two</span>";
    animin(wrap, { preset: "assemble" } as never);
    expect(animateCalls).toHaveLength(2);
    for (const call of animateCalls) {
      expect(call.keyframes).toEqual([
        { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        { offset: 1, opacity: 1 },
      ]);
      expect(call.options.duration).toBe(200);
    }
  });

  it("assemble + instant: children jump to their end state", () => {
    setReducedMotion(true);
    const wrap = div("wrap");
    wrap.innerHTML = "<span>one</span><span>two</span>";
    animin(wrap, { preset: "assemble", reducedMotion: "instant" } as never);
    expect(animateCalls).toHaveLength(2);
    for (const call of animateCalls) {
      expect(call.keyframes).toEqual([
        {
          offset: 0,
          opacity: 1,
          transform: "translate(0px, 0px)",
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
      ]);
      expect(call.options.duration).toBe(0);
    }
  });
});
