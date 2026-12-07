// @vitest-environment jsdom
// SVG handling tests (spec §11).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`) records
// every `animate()` call and models the platform contract, and a fake
// `IntersectionObserver` (jsdom 29 has none) captures its instances so
// tests can deliver fabricated entries. Nothing here asserts how motion
// looks — only that the origin normalisation, draw-in math, and
// assemble expansion behave as §11 specifies. Origin rendering itself
// ("does the scale pivot on the shape's centre?") is Samir's eye on the
// live demo, per §16.2.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animin, sequence, totalDuration } from "../src/index";
import { AniminError } from "../src/index";
// Side-effect import: assemble expands through the `fade-up` preset,
// so the built-ins must be registered in this worker before the
// assemble tests run (step 9 — core alone resolves no preset names).
import "../src/presets/index";
import {
  animateCalls,
  installWaapi,
  resetWaapi,
  type FakeAnimation,
} from "./waapi";

const fade600 = (extra?: Record<string, unknown>) => ({
  effects: [{ name: "opacity", from: 0, to: 1 }],
  duration: 600,
  ...extra,
});

function el(id: string): Element {
  return document.getElementById(id) as unknown as Element;
}

function animOf(target: Element): FakeAnimation {
  return animateCalls.find((c) => c.target === target)!.anim;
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

function installIO(): void {
  FakeIO.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIO);
}

beforeEach(() => {
  document.body.innerHTML = "";
  resetWaapi();
  installWaapi();
  installIO();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("transform origin (§11)", () => {
  it("does not set fill-box / origin when no transform primitive is used", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    animin(path, fade600());
    const style = (path as unknown as HTMLElement).style;
    expect(style.getPropertyValue("transform-box")).toBe("");
    expect(style.getPropertyValue("transform-origin")).toBe("");
  });

  it("overwrites an author-set origin with center, and restores it on cancel", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    const style = (path as unknown as HTMLElement).style;
    style.setProperty("transform-origin", "0 0");
    const anim = animin(path, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
    });
    // §11 owns the origin for SVG targets: the author's inline value is
    // replaced for the animation's duration — with the centre default
    // when no `origin` is given (§3.1 Rule N), or the explicit origin
    // when one is (pinned below).
    expect(style.getPropertyValue("transform-origin")).toBe("center");
    anim.cancel();
    expect(style.getPropertyValue("transform-origin")).toBe("0 0");
  });

  it("an explicit origin wins over the centre default on SVG, keeps fill-box, and restores on cancel", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    const style = (path as unknown as HTMLElement).style;
    style.setProperty("transform-origin", "0 0");
    const anim = animin(path, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
      origin: "50% 100%",
    });
    // Fill-box still applies, so the percentage resolves against the
    // shape — not the viewport (§11, Rule N).
    expect(style.getPropertyValue("transform-box")).toBe("fill-box");
    expect(style.getPropertyValue("transform-origin")).toBe("50% 100%");
    anim.cancel();
    expect(style.getPropertyValue("transform-box")).toBe("");
    expect(style.getPropertyValue("transform-origin")).toBe("0 0");
  });

  it("an explicit origin on an HTML target is the only origin it gets, and restores on cancel", () => {
    const div = document.createElement("div");
    div.id = "d";
    document.body.appendChild(div);
    const style = (div as unknown as HTMLElement).style;
    style.setProperty("transform-origin", "left top");
    const anim = animin(div, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
      origin: "right bottom",
    });
    expect(style.getPropertyValue("transform-box")).toBe("");
    expect(style.getPropertyValue("transform-origin")).toBe("right bottom");
    anim.cancel();
    expect(style.getPropertyValue("transform-origin")).toBe("left top");
  });

  it("an explicit origin is set even without a transform primitive (inert, but present and restored)", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    const style = (path as unknown as HTMLElement).style;
    const anim = animin(path, { ...fade600(), origin: "10px 20px" });
    expect(style.getPropertyValue("transform-origin")).toBe("10px 20px");
    // No transform primitive: no fill-box normalisation is needed.
    expect(style.getPropertyValue("transform-box")).toBe("");
    anim.cancel();
    expect(style.getPropertyValue("transform-origin")).toBe("");
  });

  it("an invalid origin fails validation before anything plays", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    try {
      animin(el("p"), {
        effects: [{ name: "scale", from: 0.5, to: 1 }],
        duration: 600,
        origin: "",
      });
      expect.unreachable("an empty origin must throw");
    } catch (e) {
      expect(e).toBeInstanceOf(AniminError);
      expect((e as AniminError).code).toBe("ANIMIN_INVALID_CONFIG");
      expect((e as AniminError).field).toBe("origin");
      expect((e as AniminError).fix).toBe('Use origin: "50% 50%".');
    }
    expect(animateCalls).toHaveLength(0);
  });

  it("never writes inline transform / opacity / filter / clip-path, so a pre-existing inline style survives the animation and its cancel", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    const style = (path as unknown as HTMLElement).style;
    style.setProperty("transform", "rotate(30deg)");
    style.setProperty("opacity", "0.5");
    style.setProperty("filter", "blur(2px)");
    style.setProperty("clip-path", "inset(10%)");
    const anim = animin(path, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
    });
    // The compiler writes transforms via CSS (WAAPI), never via the SVG
    // `transform` attribute or inline style — the pre-existing inline
    // values are overwritten for the animation's duration by the
    // animation cascade, and are still there underneath.
    expect(style.getPropertyValue("transform")).toBe("rotate(30deg)");
    expect(style.getPropertyValue("opacity")).toBe("0.5");
    expect(style.getPropertyValue("filter")).toBe("blur(2px)");
    expect(style.getPropertyValue("clip-path")).toBe("inset(10%)");
    anim.cancel();
    expect(style.getPropertyValue("transform")).toBe("rotate(30deg)");
    expect(style.getPropertyValue("opacity")).toBe("0.5");
    expect(style.getPropertyValue("filter")).toBe("blur(2px)");
    expect(style.getPropertyValue("clip-path")).toBe("inset(10%)");
  });
});

describe("draw-in (§11)", () => {
  const drawIn = {
    effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
    duration: 600,
  };
  const fix =
    "draw-in needs a path, circle, rect, or other SVG geometry element. Apply it to the shape itself, or use assemble on the group.";

  it("fails ANIMIN_UNSUPPORTED with field target and the §11 fix on a <g>", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path d="M0 0h10v10H0z"/></g></svg>';
    try {
      animin(el("g"), drawIn);
      expect.unreachable("draw-in on a <g> must throw");
    } catch (e) {
      expect(e).toBeInstanceOf(AniminError);
      expect((e as AniminError).code).toBe("ANIMIN_UNSUPPORTED");
      expect((e as AniminError).field).toBe("target");
      expect((e as AniminError).fix).toBe(fix);
    }
  });

  it("fails the same way on an HTML element", () => {
    const div = document.createElement("div");
    div.id = "a";
    document.body.appendChild(div);
    try {
      animin(el("a"), drawIn);
      expect.unreachable("draw-in on a <div> must throw");
    } catch (e) {
      expect(e).toBeInstanceOf(AniminError);
      expect((e as AniminError).code).toBe("ANIMIN_UNSUPPORTED");
      expect((e as AniminError).field).toBe("target");
      expect((e as AniminError).fix).toBe(fix);
    }
  });

  it("restores a pre-existing stroke-dasharray on cancel", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = el("p");
    const style = (path as unknown as HTMLElement).style;
    style.setProperty("stroke-dasharray", "4 2");
    (path as unknown as { getTotalLength: () => number }).getTotalLength =
      () => 120;
    const anim = animin(path, drawIn);
    expect(style.getPropertyValue("stroke-dasharray")).toBe("120");
    anim.cancel();
    expect(style.getPropertyValue("stroke-dasharray")).toBe("4 2");
  });
});

describe("assemble (§11, §8.5)", () => {
  it("fades up each element child in document order, staggered by gap 80", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/><rect id="p3" width="1" height="1"/></g></svg>';
    const g = el("g");
    const first = animin(g, { preset: "assemble" });
    expect(animateCalls).toHaveLength(3);
    expect(animateCalls.map((c) => (c.target as Element).id)).toEqual([
      "p1",
      "p2",
      "p3",
    ]);
    // fade-up (§8.1): opacity 0→1, translate y 24→0, 600 ms, smooth.
    for (const c of animateCalls) {
      expect(c.keyframes).toEqual([
        {
          offset: 0,
          opacity: 0,
          transform: "translate(0px, 24px)",
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
      ]);
      expect(c.options).toMatchObject({
        duration: 600,
        easing: "linear",
      });
    }
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 80, 160]);
    expect(first).toBe(animateCalls[0].anim);
  });

  it("honours a gap override, and passes timing overrides through (Rule E)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/><rect id="p3" width="1" height="1"/></g></svg>';
    animin(el("g"), {
      preset: "assemble",
      gap: 200,
      duration: 900,
      easing: "linear",
    });
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 200, 400]);
    for (const c of animateCalls) {
      expect(c.options).toMatchObject({ duration: 900, easing: "linear" });
    }
  });

  it("skips non-element children", () => {
    document.body.innerHTML =
      '<svg><g id="g">text<!-- a comment --><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    animin(el("g"), { preset: "assemble" });
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls.map((c) => (c.target as Element).id)).toEqual([
      "p1",
      "p2",
    ]);
  });

  it("assembles an <svg> root's children, and any element's children — not just <g>", () => {
    document.body.innerHTML =
      '<svg id="s"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></svg>' +
      '<div id="d"><div id="c1"></div><div id="c2"></div></div>';
    animin(el("s"), { preset: "assemble" });
    animin(el("d"), { preset: "assemble" });
    expect(animateCalls).toHaveLength(4);
    expect(animateCalls.map((c) => (c.target as Element).id)).toEqual([
      "p1",
      "p2",
      "c1",
      "c2",
    ]);
    // HTML children keep their sane defaults: no fill-box.
    const c1 = el("c1") as unknown as HTMLElement;
    expect(c1.style.getPropertyValue("transform-box")).toBe("");
  });

  it("gives SVG children fill-box + centered origin (translate is a transform primitive)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    const anim = animin(el("g"), { preset: "assemble" });
    const p1 = el("p1") as unknown as HTMLElement;
    expect(p1.style.getPropertyValue("transform-box")).toBe("fill-box");
    expect(p1.style.getPropertyValue("transform-origin")).toBe("center");
    anim.cancel();
    expect(p1.style.getPropertyValue("transform-box")).toBe("");
    expect(p1.style.getPropertyValue("transform-origin")).toBe("");
  });

  it("plays nothing and warns (not an error) on a container with no element children", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    document.body.innerHTML = '<svg><g id="g"></g></svg>';
    const anim = animin(el("g"), { preset: "assemble" });
    expect(animateCalls).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/assemble/);
    expect(anim.playState).toBe("finished");
    await expect(anim.finished).resolves.toBeUndefined();
  });

  it("does not assemble when explicit effects are present (Rule A: effects win)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    animin(el("g"), { preset: "assemble", ...fade600() });
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].target).toBe(el("g"));
    expect(animateCalls[0].keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
  });

  it("one trigger gates the whole assemble: click fires every child, re-click restarts them", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    const g = el("g");
    animin(g, { preset: "assemble", trigger: { type: "click" } });
    expect(animateCalls).toHaveLength(2);
    for (const c of animateCalls) {
      expect(c.anim.playState).toBe("paused");
      expect(c.anim.calls).toEqual(["pause"]);
    }
    g.dispatchEvent(new Event("click"));
    for (const c of animateCalls) {
      expect(c.anim.playState).toBe("running");
      expect(c.anim.calls).toEqual(["pause", "play"]);
    }
    g.dispatchEvent(new Event("click"));
    for (const c of animateCalls) {
      expect(c.anim.calls).toEqual(["pause", "play", "play"]);
    }
  });

  it("in-view observes the container, not the children, and fires them all on entry", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    const g = el("g");
    animin(g, { preset: "assemble", trigger: { type: "in-view" } });
    expect(FakeIO.instances).toHaveLength(1);
    expect(FakeIO.instances[0].observed).toEqual([g]);
    for (const c of animateCalls) {
      expect(c.anim.playState).toBe("paused");
    }
    FakeIO.instances[0].fire([{ target: g, isIntersecting: true }]);
    for (const c of animateCalls) {
      expect(c.anim.playState).toBe("running");
    }
  });

  it("manual never auto-plays; the returned animation is the first child's only", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    const anim = animin(el("g"), {
      preset: "assemble",
      trigger: { type: "manual" },
    });
    expect(anim).toBe(animateCalls[0].anim);
    for (const c of animateCalls) {
      expect(c.anim.playState).toBe("paused");
    }
    // The returned reference is the first child's native Animation, so
    // playing it starts that child only — full manual control of an
    // assemble belongs to a sequence, as with any multi-target animin().
    anim.play();
    expect(animateCalls[0].anim.playState).toBe("running");
    expect(animateCalls[1].anim.playState).toBe("paused");
  });

  it("interrupts a different running animation on a child at fire time (§5.3)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    animin(el("p1"), fade600());
    expect(animateCalls).toHaveLength(1);
    animin(el("g"), { preset: "assemble" });
    expect(animateCalls).toHaveLength(3);
    expect(animateCalls[0].anim.calls).toContain("cancel");
  });
});

describe("assemble inside sequence() (§11, #49)", () => {
  // The Confusion Matrix case (demo spec §4.3): eight children, gap 80,
  // 600 ms each — the step is 7 × 80 + 600 = 1,160 ms.
  function matrix(): Element {
    document.body.innerHTML =
      '<div id="m"><span id="c1"></span><span id="c2"></span><span id="c3"></span><span id="c4"></span><span id="c5"></span><span id="c6"></span><span id="c7"></span><span id="c8"></span></div>';
    return el("m");
  }

  it("expands an assemble step — the same expansion animin() performs", () => {
    const m = matrix();
    const tl = sequence([{ target: "#m", config: { preset: "assemble" } }]);
    expect(animateCalls).toHaveLength(8);
    expect(animateCalls.map((c) => (c.target as Element).id)).toEqual([
      "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8",
    ]);
    expect(animateCalls.map((c) => c.options.delay)).toEqual([
      0, 80, 160, 240, 320, 400, 480, 560,
    ]);
    // fade-up (§8.1): opacity 0→1, translate y 24→0, 600 ms, smooth.
    for (const c of animateCalls) {
      expect(c.keyframes).toEqual([
        {
          offset: 0,
          opacity: 0,
          transform: "translate(0px, 24px)",
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
      ]);
      expect(c.options).toMatchObject({
        duration: 600,
        easing: "linear",
      });
    }
    expect(tl.animations).toHaveLength(8);
    expect(tl.totalDuration).toBe(1160);
    // The two paths agree exactly: animin() on the same container
    // produces the same delays and keyframes.
    resetWaapi();
    animin(m, { preset: "assemble" });
    expect(animateCalls.map((c) => c.options.delay)).toEqual([
      0, 80, 160, 240, 320, 400, 480, 560,
    ]);
    expect(animateCalls[0].keyframes).toEqual([
      {
        offset: 0,
        opacity: 0,
        transform: "translate(0px, 24px)",
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
    ]);
    // The timeline plays the children: created paused, running on play().
    resetWaapi();
    const tl2 = sequence([{ target: "#m", config: { preset: "assemble" } }]);
    for (const c of animateCalls) expect(c.anim.playState).toBe("paused");
    tl2.play();
    for (const c of animateCalls) expect(c.anim.playState).toBe("running");
    expect(tl2.totalDuration).toBe(1160);
  });

  it("counts the expansion in totalDuration and in the serial slot (Rule L)", () => {
    matrix();
    const after = document.createElement("div");
    after.id = "after";
    document.body.appendChild(after);
    const steps = [
      { target: "#m", config: { preset: "assemble" } },
      { target: "#after", config: fade600() },
    ];
    const tl = sequence(steps);
    // 1,160 + 600 — not 600 + 600: the step after the assemble starts
    // when the last child finishes, not when the bare step would.
    expect(tl.totalDuration).toBe(1760);
    expect(animateCalls).toHaveLength(9);
    expect(animateCalls[8].options.delay).toBe(1160);
    // The pure computation still counts the bare assemble step as 600
    // (one-child floor — it cannot see the children).
    expect(totalDuration({ steps })).toBe(1200);
    // Parallel: the max of the expansion and the other step.
    resetWaapi();
    const tlp = sequence(steps, { mode: "parallel" });
    expect(tlp.totalDuration).toBe(1160);
    expect(animateCalls[8].options.delay).toBe(0);
  });

  it("uses options.target as the container when the step omits one", () => {
    const m = matrix();
    const tl = sequence([{ config: { preset: "assemble" } }], { target: m });
    expect(animateCalls).toHaveLength(8);
    expect(tl.totalDuration).toBe(1160);
  });

  it("plays the children under a sequence trigger (load)", () => {
    matrix();
    sequence([{ target: "#m", config: { preset: "assemble" } }], {
      trigger: { type: "load" },
    });
    expect(animateCalls).toHaveLength(8);
    for (const c of animateCalls) expect(c.anim.playState).toBe("running");
  });

  it("honours a gap override, and passes timing overrides through (Rule E)", () => {
    document.body.innerHTML =
      '<div id="g"><span id="c1"></span><span id="c2"></span><span id="c3"></span></div>';
    const tl = sequence([
      {
        target: "#g",
        config: { preset: "assemble", gap: 200, duration: 900, easing: "linear" },
      },
    ]);
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 200, 400]);
    for (const c of animateCalls) {
      expect(c.options).toMatchObject({ duration: 900, easing: "linear" });
    }
    expect(tl.totalDuration).toBe(1300);
  });

  it("forwards origin to the children — in a sequence and in animin() (Rule N, #49)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    sequence([{ target: "#g", config: { preset: "assemble", origin: "20% 80%" } }]);
    for (const id of ["p1", "p2"]) {
      const p = el(id) as unknown as HTMLElement;
      expect(p.style.getPropertyValue("transform-box")).toBe("fill-box");
      expect(p.style.getPropertyValue("transform-origin")).toBe("20% 80%");
    }
    // The animin() path agrees: the same explicit origin reaches the children.
    resetWaapi();
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    animin(el("g"), { preset: "assemble", origin: "20% 80%" });
    for (const id of ["p1", "p2"]) {
      const p = el(id) as unknown as HTMLElement;
      expect(p.style.getPropertyValue("transform-origin")).toBe("20% 80%");
    }
    // HTML children keep their sane defaults: origin set, no fill-box.
    resetWaapi();
    document.body.innerHTML =
      '<div id="d"><div id="c1"></div><div id="c2"></div></div>';
    sequence([{ target: "#d", config: { preset: "assemble", origin: "10% 90%" } }]);
    const c1 = el("c1") as unknown as HTMLElement;
    expect(c1.style.getPropertyValue("transform-box")).toBe("");
    expect(c1.style.getPropertyValue("transform-origin")).toBe("10% 90%");
  });

  it("ignores mode — children always fade up (assemble is direction-neutral)", () => {
    matrix();
    sequence([{ target: "#m", config: { preset: "assemble", mode: "out" } }]);
    expect(animateCalls).toHaveLength(8);
    for (const c of animateCalls) {
      expect(c.keyframes).toEqual([
        {
          offset: 0,
          opacity: 0,
          transform: "translate(0px, 24px)",
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        { offset: 1, opacity: 1, transform: "translate(0px, 0px)" },
      ]);
      expect(c.options).toMatchObject({ duration: 600 });
    }
  });

  it("does not expand when explicit effects are present (Rule A: effects win)", () => {
    document.body.innerHTML =
      '<svg><g id="g"><path id="p1" d="M0 0h1v1H0z"/><circle id="p2" r="1"/></g></svg>';
    const tl = sequence([
      { target: "#g", config: { preset: "assemble", ...fade600() } },
    ]);
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].target).toBe(el("g"));
    expect(tl.totalDuration).toBe(600);
  });

  it("expands every container when the step target matches several", () => {
    document.body.innerHTML =
      '<div id="a"><span id="a1"></span><span id="a2"></span></div>' +
      '<div id="b"><span id="b1"></span><span id="b2"></span><span id="b3"></span></div>';
    const tl = sequence([{ target: "#a, #b", config: { preset: "assemble" } }]);
    expect(animateCalls).toHaveLength(5);
    expect(animateCalls.map((c) => (c.target as Element).id)).toEqual([
      "a1", "a2", "b1", "b2", "b3",
    ]);
    expect(animateCalls.map((c) => c.options.delay)).toEqual([
      0, 80, 0, 80, 160,
    ]);
    // The step ends when its slowest container finishes: max(80 + 600, 160 + 600).
    expect(tl.totalDuration).toBe(760);
  });

  it("plays nothing and warns (not an error) on a container with no element children", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    document.body.innerHTML = '<div id="e"></div>';
    const tl = sequence([{ target: "#e", config: { preset: "assemble" } }]);
    expect(animateCalls).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/assemble/);
    // Nothing plays, so the step contributes no time.
    expect(tl.totalDuration).toBe(0);
    expect(tl.animations).toHaveLength(0);
  });
});
