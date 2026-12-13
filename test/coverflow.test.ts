// @vitest-environment jsdom
// Coverflow helper tests (spec §9.6, #109): layout maths for offsets
// −4..4, visible cap, clamp/warning, empty container, mid-flight
// re-call sampling/cancellation, centre flat/visible, adversarial
// validation, reduced-motion flat layout, handle semantics.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AniminError, clearCompileCache, coverflow } from "../src/index";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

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

/** A stage with `n` button cards, each stubbed to `width` layout px. */
function stage(n: number, width = 200): HTMLElement {
  const el = document.createElement("div");
  for (let i = 0; i < n; i++) {
    const card = document.createElement("button");
    card.type = "button";
    card.textContent = `Card ${i + 1}`;
    Object.defineProperty(card, "offsetWidth", { value: width, configurable: true });
    el.appendChild(card);
  }
  document.body.appendChild(el);
  return el;
}

const cardsOf = (el: HTMLElement) => Array.from(el.children) as HTMLElement[];
/** The to-keyframe transform/opacity recorded for card `i` of the last run. */
function toKf(i: number, runSize: number) {
  const call = animateCalls[animateCalls.length - runSize + i];
  const kf = call.keyframes[call.keyframes.length - 1] as Record<string, unknown>;
  return { transform: kf.transform as string, opacity: kf.opacity as number, call };
}
function fromKf(i: number, runSize: number) {
  const call = animateCalls[animateCalls.length - runSize + i];
  const kf = call.keyframes[0] as Record<string, unknown>;
  return { transform: kf.transform as string, opacity: kf.opacity as number, call };
}

beforeEach(() => {
  clearCompileCache();
  installWaapi();
  resetWaapi();
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).matchMedia;
  vi.restoreAllMocks();
});

describe("coverflow layout maths", () => {
  it("offsets −4..4 follow the §9.6 model exactly (defaults, width 200)", () => {
    const el = stage(9);
    coverflow(el, { active: 4 });
    // x = o×0.55×200, rotateY = −sign(o)×45, depth = −|o|×140,
    // scale = 0.88^|o|, opacity = 0.72^|o| (0 beyond visible=3).
    const expected: Array<[string, number]> = [
      ["perspective(1000px) translate3d(-440px, 0px, -560px) rotateX(0deg) rotateY(45deg) scale(0.599695)", 0],
      ["perspective(1000px) translate3d(-330px, 0px, -420px) rotateX(0deg) rotateY(45deg) scale(0.681472)", 0.373248],
      ["perspective(1000px) translate3d(-220px, 0px, -280px) rotateX(0deg) rotateY(45deg) scale(0.7744)", 0.5184],
      ["perspective(1000px) translate3d(-110px, 0px, -140px) rotateX(0deg) rotateY(45deg) scale(0.88)", 0.72],
      ["perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)", 1],
      ["perspective(1000px) translate3d(110px, 0px, -140px) rotateX(0deg) rotateY(-45deg) scale(0.88)", 0.72],
      ["perspective(1000px) translate3d(220px, 0px, -280px) rotateX(0deg) rotateY(-45deg) scale(0.7744)", 0.5184],
      ["perspective(1000px) translate3d(330px, 0px, -420px) rotateX(0deg) rotateY(-45deg) scale(0.681472)", 0.373248],
      ["perspective(1000px) translate3d(440px, 0px, -560px) rotateX(0deg) rotateY(-45deg) scale(0.599695)", 0],
    ];
    expected.forEach(([transform, opacity], i) => {
      const kf = toKf(i, 9);
      expect(kf.transform, `card ${i}`).toBe(transform);
      expect(kf.opacity, `card ${i}`).toBeCloseTo(opacity, 10);
      expect(kf.call.options.duration).toBe(600);
      expect(kf.call.options.fill).toBe("both");
    });
    // First call fans out from the identity (natural) position.
    expect(fromKf(0, 9).transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)",
    );
    expect(fromKf(0, 9).opacity).toBe(1);
  });

  it("centre is flat/visible/tabbable; hidden cards are inert; stacking by |offset|", () => {
    const el = stage(9);
    coverflow(el, { active: 4 });
    const cards = cardsOf(el);
    expect(cards[4].getAttribute("aria-hidden")).toBeNull();
    expect(cards[4].style.pointerEvents).toBe("");
    expect(cards[4].getAttribute("tabindex")).toBeNull();
    expect(cards[4].style.zIndex).toBe("9");
    for (const i of [0, 8]) {
      expect(cards[i].getAttribute("aria-hidden")).toBe("true");
      expect(cards[i].style.pointerEvents).toBe("none");
      expect(cards[i].getAttribute("tabindex")).toBe("-1");
      expect(cards[i].style.zIndex).toBe("5");
    }
    // Visible side cards: shown, clickable, but not tabbable (§9.6).
    expect(cards[5].getAttribute("aria-hidden")).toBeNull();
    expect(cards[5].style.pointerEvents).toBe("");
    expect(cards[5].getAttribute("tabindex")).toBe("-1");
    expect(cards[5].style.zIndex).toBe("8");
  });

  it("visible cap is configurable, including 0 (centre only)", () => {
    const el = stage(5);
    coverflow(el, { active: 2, visible: 1 });
    const cards = cardsOf(el);
    expect(toKf(0, 5).opacity).toBe(0);
    expect(cards[0].getAttribute("aria-hidden")).toBe("true");
    expect(toKf(1, 5).opacity).toBeCloseTo(0.72, 10);
    const el2 = stage(3);
    coverflow(el2, { active: 1, visible: 0 });
    expect(toKf(0, 3).opacity).toBe(0);
    expect(toKf(1, 3).opacity).toBe(1);
    expect(toKf(2, 3).opacity).toBe(0);
  });

  it("angle caps at ±60°; every option is honoured", () => {
    const el = stage(3, 100);
    coverflow(el, {
      active: 1, angle: 90, perspective: 800, spacing: 1, depth: 50,
      scale: 0.5, opacity: 0.25, duration: 250, easing: "linear",
    });
    expect(toKf(2, 3).transform).toBe(
      "perspective(800px) translate3d(100px, 0px, -50px) rotateX(0deg) rotateY(-60deg) scale(0.5)",
    );
    expect(toKf(2, 3).opacity).toBe(0.25);
    expect(toKf(2, 3).call.options.duration).toBe(250);
    expect(
      (animateCalls[2].keyframes[0] as Record<string, unknown>).easing,
    ).toBe("linear");
  });

  it("depth clamps to the tilt range instead of throwing at far offsets", () => {
    const el = stage(9);
    expect(() => coverflow(el, { active: 4, depth: 600 })).not.toThrow();
    expect(toKf(8, 9).transform).toContain("translate3d(440px, 0px, -2000px)");
  });

  it("spacing steps by the centre card's width, not each card's own", () => {
    const el = stage(3, 100);
    Object.defineProperty(cardsOf(el)[1], "offsetWidth", { value: 300 });
    coverflow(el, { active: 1 });
    expect(toKf(2, 3).transform).toContain("translate3d(165px,");
    expect(toKf(0, 3).transform).toContain("translate3d(-165px,");
  });

  it("non-element children are not cards", () => {
    const el = stage(2);
    el.insertBefore(document.createTextNode("  "), el.firstChild);
    const handle = coverflow(el, { active: 0 });
    expect(handle.animations).toHaveLength(2);
  });

  it("adds no event listeners to container or cards", () => {
    const el = stage(3);
    const spies = [el, ...cardsOf(el)].map((n) =>
      vi.spyOn(n, "addEventListener"),
    );
    coverflow(el, { active: 1 });
    coverflow(el, { active: 2 });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("restores a card's original tabindex when it becomes centre", () => {
    const el = stage(3);
    cardsOf(el)[2].setAttribute("tabindex", "0");
    coverflow(el, { active: 1 });
    expect(cardsOf(el)[2].getAttribute("tabindex")).toBe("-1");
    coverflow(el, { active: 2 });
    expect(cardsOf(el)[2].getAttribute("tabindex")).toBe("0");
    expect(cardsOf(el)[1].getAttribute("tabindex")).toBe("-1");
  });
});

describe("coverflow host-state mistakes", () => {
  it("clamps out-of-range and fractional active with exactly one warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = stage(3);
    coverflow(el, { active: 99 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("clamped to 2");
    expect(toKf(2, 3).opacity).toBe(1);
    warn.mockClear();
    coverflow(el, { active: -4 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(toKf(0, 3).opacity).toBe(1);
    warn.mockClear();
    coverflow(el, { active: 1.6 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(toKf(2, 3).opacity).toBe(1);
    warn.mockClear();
    coverflow(el, { active: 1 });
    expect(warn).not.toHaveBeenCalled();
  });

  it("empty container is a no-op with one warning and a settled handle", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = document.createElement("div");
    document.body.appendChild(el);
    const handle = coverflow(el, { active: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(handle.animations).toEqual([]);
    expect(handle.totalDuration).toBe(0);
    await expect(handle.finished).resolves.toBeUndefined();
    expect(animateCalls).toHaveLength(0);
    expect(() => handle.cancel()).not.toThrow();
  });
});

describe("coverflow validation", () => {
  it.each([
    [null, { active: 0 }, "container"],
    ["#stage", { active: 0 }, "container"],
    ["EL", null, "options"],
    ["EL", { active: 0, bogus: 1 }, "bogus"],
    ["EL", {}, "active"],
    ["EL", { active: Number.NaN }, "active"],
    ["EL", { active: "1" }, "active"],
    ["EL", { active: 0, angle: -1 }, "angle"],
    ["EL", { active: 0, angle: 181 }, "angle"],
    ["EL", { active: 0, perspective: 0 }, "perspective"],
    ["EL", { active: 0, perspective: -100 }, "perspective"],
    ["EL", { active: 0, spacing: -0.1 }, "spacing"],
    ["EL", { active: 0, depth: -1 }, "depth"],
    ["EL", { active: 0, scale: 0 }, "scale"],
    ["EL", { active: 0, scale: -0.5 }, "scale"],
    ["EL", { active: 0, opacity: -0.1 }, "opacity"],
    ["EL", { active: 0, opacity: 1.1 }, "opacity"],
    ["EL", { active: 0, visible: -1 }, "visible"],
    ["EL", { active: 0, visible: 1.5 }, "visible"],
    ["EL", { active: 0, duration: -1 }, "duration"],
    ["EL", { active: 0, duration: 60001 }, "duration"],
    ["EL", { active: 0, easing: "bogus" }, "easing"],
    ["EL", { active: 0, easing: 42 }, "easing"],
    ["EL", { active: 0, reducedMotion: "yes" }, "reducedMotion"],
  ])("rejects container=%o options=%o at field %s", (container, options, field) => {
    const el = stage(3);
    let err: unknown;
    try {
      coverflow(
        (container === "EL" ? el : container) as never,
        options as never,
      );
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AniminError);
    const ae = err as AniminError;
    expect(ae.field).toBe(field);
    expect(ae.code).toBe("ANIMIN_INVALID_CONFIG");
    expect(ae.expected.length).toBeGreaterThan(0);
    expect(ae.fix.length).toBeGreaterThan(0);
    expect(animateCalls).toHaveLength(0);
  });

  it("accepts boundary values", () => {
    const el = stage(3);
    expect(() =>
      coverflow(el, {
        active: 1, angle: 0, spacing: 0, depth: 0, opacity: 0,
        visible: 0, duration: 0, easing: "cubic-bezier(0.2, 0, 0, 1)",
      }),
    ).not.toThrow();
    expect(() =>
      coverflow(el, { active: 1, angle: 180, opacity: 1, easing: "steps(4)" }),
    ).not.toThrow();
  });
});

describe("coverflow re-call and handle", () => {
  it("mid-flight re-call samples current positions and cancels the old run", () => {
    const el = stage(3);
    const first = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    // Half-way through (linear): card 0 is halfway identity → offset −1.
    for (const call of animateCalls) call.anim.currentTime = 300;
    const second = coverflow(el, { active: 2, duration: 600, easing: "linear" });
    for (const anim of first.animations) {
      expect(anim.playState).toBe("idle");
    }
    expect(fromKf(0, 3).transform).toBe(
      "perspective(1000px) translate3d(-55px, 0px, -70px) rotateX(0deg) rotateY(22.5deg) scale(0.94)",
    );
    expect(fromKf(0, 3).opacity).toBeCloseTo(0.86, 10);
    expect(second.animations).toHaveLength(3);
    expect(second.totalDuration).toBe(600);
  });

  it("eased sampling follows the easing curve, not linear time", () => {
    const el = stage(3);
    coverflow(el, { active: 1, duration: 600, easing: "smooth" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    coverflow(el, { active: 2, duration: 600, easing: "linear" });
    // smooth = cubic-bezier(0.22, 1, 0.36, 1): at p=0.5 progress ≈ 0.961,
    // so card 0 is almost at its offset −1 target (x −110), not halfway.
    const m = fromKf(0, 3).transform.match(/translate3d\((-?[\d.]+)px/);
    const x = Number(m![1]);
    expect(x).toBeLessThan(-100);
    expect(x).toBeGreaterThan(-110);
  });

  it("re-call after finish starts from the previous targets exactly", () => {
    const el = stage(3);
    const first = coverflow(el, { active: 1 });
    for (const anim of first.animations) anim.finish();
    coverflow(el, { active: 0 });
    expect(fromKf(2, 3).transform).toBe(
      "perspective(1000px) translate3d(110px, 0px, -140px) rotateX(0deg) rotateY(-45deg) scale(0.88)",
    );
    expect(toKf(2, 3).transform).toContain("translate3d(220px, 0px, -280px)");
  });

  it("finished resolves on finish and on supersede, never rejects", async () => {
    const el = stage(3);
    const first = coverflow(el, { active: 1 });
    const second = coverflow(el, { active: 2 });
    await expect(first.finished).resolves.toBeUndefined();
    for (const anim of second.animations) anim.finish();
    await expect(second.finished).resolves.toBeUndefined();
  });

  it("cancel freezes cards at sampled positions; re-call resumes from the freeze", async () => {
    const el = stage(3);
    const handle = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    handle.cancel();
    const cards = cardsOf(el);
    expect(cards[0].style.transform).toBe(
      "perspective(1000px) translate3d(-55px, 0px, -70px) rotateX(0deg) rotateY(22.5deg) scale(0.94)",
    );
    expect(Number(cards[0].style.opacity)).toBeCloseTo(0.86, 10);
    for (const anim of handle.animations) expect(anim.playState).toBe("idle");
    await expect(handle.finished).resolves.toBeUndefined();
    coverflow(el, { active: 2, duration: 600, easing: "linear" });
    expect(fromKf(0, 3).transform).toContain("translate3d(-55px, 0px, -70px)");
    // A stale handle's cancel must not freeze the new run.
    handle.cancel();
    expect(animateCalls[animateCalls.length - 1].anim.playState).toBe("running");
  });
});

describe("coverflow freeze through the target module (#144)", () => {
  it("cancel after finish freezes every card; hidden cards stay hidden/inert", () => {
    const el = stage(9);
    const handle = coverflow(el, { active: 4 });
    for (const anim of handle.animations) anim.finish();
    handle.cancel();
    const cards = cardsOf(el);
    // Centre flat, visible, tabbable.
    expect(cards[4].style.transform).toBe(
      "perspective(1000px) translate3d(0px, 0px, 0px) rotateX(0deg) rotateY(0deg) scale(1)",
    );
    expect(cards[4].style.opacity).toBe("1");
    expect(cards[4].getAttribute("aria-hidden")).toBeNull();
    expect(cards[4].getAttribute("tabindex")).toBeNull();
    // Hidden cards: frozen at opacity 0, still inert after cancel.
    for (const i of [0, 8]) {
      expect(cards[i].style.opacity).toBe("0");
      expect(cards[i].style.pointerEvents).toBe("none");
      expect(cards[i].getAttribute("aria-hidden")).toBe("true");
      expect(cards[i].getAttribute("tabindex")).toBe("-1");
    }
    expect(cards[0].style.transform).toBe(
      "perspective(1000px) translate3d(-440px, 0px, -560px) rotateX(0deg) rotateY(45deg) scale(0.599695)",
    );
    // The module decided the tilt centre origin for the freeze.
    expect(cards[0].style.transformOrigin).toBe("center");
    expect(cards[4].style.transformOrigin).toBe("center");
  });

  it("double cancel is idempotent — the freeze does not move", () => {
    const el = stage(3);
    const handle = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    handle.cancel();
    const frozen = cardsOf(el).map((c) => [c.style.transform, c.style.opacity]);
    handle.cancel();
    handle.cancel();
    expect(cardsOf(el).map((c) => [c.style.transform, c.style.opacity])).toEqual(
      frozen,
    );
  });

  it("re-call restores the author's inline styles the freeze replaced", () => {
    const el = stage(3);
    const cards = cardsOf(el);
    cards[0].style.transform = "translateX(5px)";
    cards[0].style.opacity = "0.5";
    cards[0].style.transformOrigin = "0 0";
    const handle = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    handle.cancel();
    expect(cards[0].style.transform).toContain("translate3d(-55px");
    expect(cards[0].style.transformOrigin).toBe("center");
    // Flat re-call: no tilt, so no origin is decided — the inline
    // styles underneath must be the author's again, not the freeze.
    coverflow(el, { active: 2, reducedMotion: "instant" });
    expect(cards[0].style.transform).toBe("translateX(5px)");
    expect(cards[0].style.opacity).toBe("0.5");
    expect(cards[0].style.transformOrigin).toBe("0 0");
  });

  it("re-call mid-flight, then cancel: freeze samples the new run, not the old", () => {
    const el = stage(3);
    const first = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    first.cancel();
    const second = coverflow(el, { active: 2, duration: 600, easing: "linear" });
    // Half-way through the second run card 0 is halfway between the
    // freeze (x −55) and its offset −2 target (x −220): x −137.5.
    for (const call of animateCalls.slice(3)) call.anim.currentTime = 300;
    second.cancel();
    expect(cardsOf(el)[0].style.transform).toContain("translate3d(-137.5px");
    for (const anim of second.animations) expect(anim.playState).toBe("idle");
    // The stale first handle still cannot touch the freeze.
    const frozen = cardsOf(el)[0].style.transform;
    first.cancel();
    expect(cardsOf(el)[0].style.transform).toBe(frozen);
  });

  it("flat (reduced-motion) freeze writes no origin and restores on re-call", () => {
    const el = stage(3);
    const handle = coverflow(el, { active: 1, reducedMotion: "instant" });
    handle.cancel();
    const cards = cardsOf(el);
    // 0.55 × 200 in float is 110.00000000000001 — the freeze writes
    // the sampled state verbatim, as it always has.
    expect(cards[2].style.transform).toContain("scale(0.88)");
    expect(
      Number(cards[2].style.transform.match(/translate\((-?[\d.]+)px/)![1]),
    ).toBeCloseTo(110, 10);
    expect(cards[2].style.opacity).toBe("0.72");
    expect(cards[2].style.transformOrigin).toBe("");
    coverflow(el, { active: 2, reducedMotion: "instant" });
    expect(cards[2].style.transform).toBe("");
    expect(cards[2].style.opacity).toBe("");
  });

  it("cancel is safe after the cards are removed from the document", () => {
    const el = stage(3);
    const handle = coverflow(el, { active: 1, duration: 600, easing: "linear" });
    for (const call of animateCalls) call.anim.currentTime = 300;
    const cards = cardsOf(el);
    el.remove();
    expect(() => handle.cancel()).not.toThrow();
    expect(cards[0].style.transform).toContain("translate3d(-55px");
    expect(() => coverflow(el, { active: 2 })).not.toThrow();
  });

  it("empty container: cancel twice, still one warning, no animations", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = document.createElement("div");
    document.body.appendChild(el);
    const handle = coverflow(el, { active: 0 });
    handle.cancel();
    handle.cancel();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(animateCalls).toHaveLength(0);
    await expect(handle.finished).resolves.toBeUndefined();
  });
});

describe("coverflow reduced motion", () => {
  it("OS preference: flat static layout, no rotation/depth, centre emphasised", () => {
    setReducedMotion(true);
    const el = stage(5);
    const handle = coverflow(el, { active: 2 });
    expect(handle.totalDuration).toBe(0);
    for (let i = 0; i < 5; i++) {
      const kf = toKf(i, 5);
      expect(kf.transform).not.toContain("perspective(");
      expect(kf.transform).not.toContain("rotateY");
      expect(kf.call.options.duration).toBe(0);
    }
    expect(toKf(2, 5).transform).toBe("translate(0px, 0px) scale(1)");
    expect(toKf(2, 5).opacity).toBe(1);
    expect(toKf(3, 5).transform).toBe("translate(110px, 0px) scale(0.88)");
    expect(toKf(3, 5).opacity).toBeCloseTo(0.72, 10);
    // Active card visible and operable.
    expect(cardsOf(el)[2].getAttribute("aria-hidden")).toBeNull();
    expect(cardsOf(el)[2].style.pointerEvents).toBe("");
  });

  it('reducedMotion "off" animates in 3D despite the OS preference', () => {
    setReducedMotion(true);
    const el = stage(3);
    coverflow(el, { active: 1, reducedMotion: "off" });
    expect(toKf(2, 3).transform).toContain("rotateY(-45deg)");
    expect(toKf(2, 3).call.options.duration).toBe(600);
  });

  it('reducedMotion "instant" forces the flat layout without the OS preference', () => {
    const el = stage(3);
    coverflow(el, { active: 1, reducedMotion: "instant" });
    expect(toKf(2, 3).transform).toBe("translate(110px, 0px) scale(0.88)");
    expect(toKf(2, 3).call.options.duration).toBe(0);
  });
});
