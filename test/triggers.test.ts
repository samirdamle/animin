// @vitest-environment jsdom
// Trigger tests (spec §6).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`) records
// every `animate()` call and models the platform contract, and a fake
// `IntersectionObserver` (jsdom 29 has none) captures its instances so
// tests can deliver fabricated entries. Nothing here asserts how motion
// looks — only that each trigger fires (and does not fire) under its
// condition, with the spec's defaults.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animin, sequence } from "../src/index";
import { mergeEventOverrides } from "../src/triggers";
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

function div(id: string): HTMLDivElement {
  const el = document.createElement("div");
  el.id = id;
  document.body.appendChild(el);
  return el;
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

function animOf(el: Element): FakeAnimation {
  return animateCalls.find((c) => c.target === el)!.anim;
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

describe("load / manual", () => {
  it("load plays immediately", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "load" } }));
    expect(anim.playState).toBe("running");
    expect(FakeIO.instances).toHaveLength(0);
  });

  it("manual never auto-plays; the caller starts it", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "manual" } }));
    expect(anim.playState).toBe("paused");
    expect(animOf(el).calls).toEqual(["pause"]);
    expect(FakeIO.instances).toHaveLength(0);
    anim.play();
    expect(anim.playState).toBe("running");
  });

  it("a non-load/manual trigger does not play at once (the step-5 gap)", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "hover" } }));
    expect(anim.playState).toBe("paused");
    expect(animOf(el).calls).toEqual(["pause"]);
  });
});

describe("in-view", () => {
  it("does not play until the observer reports an entry, with spec defaults", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "in-view" } }));
    expect(FakeIO.instances).toHaveLength(1);
    expect(FakeIO.instances[0].observed).toEqual([el]);
    expect(FakeIO.instances[0].options).toEqual({
      threshold: 0.2,
      rootMargin: "0px",
    });
    expect(anim.playState).toBe("paused");
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(anim.playState).toBe("running");
  });

  it("passes threshold / rootMargin through to the observer", () => {
    const el = div("a");
    animin(el, fade600({
      trigger: { type: "in-view", threshold: 0.5, rootMargin: "10px" },
    }));
    expect(FakeIO.instances[0].options).toEqual({
      threshold: 0.5,
      rootMargin: "10px",
    });
  });

  it("once: true (default) disconnects after the first fire", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "in-view" } }));
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(FakeIO.instances[0].disconnected).toBe(true);
    expect(anim.playState).toBe("running");
  });

  it("once: false replays on every entry, resetting to `from` on exit", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "in-view", once: false },
    }));
    const io = FakeIO.instances[0];
    const fake = animOf(el);
    // Below the fold at first: the initial non-intersecting entry must
    // not reset an animation that never started.
    io.fire([{ target: el, isIntersecting: false }]);
    expect(fake.calls).toEqual(["pause"]);
    expect(anim.playState).toBe("paused");
    io.fire([{ target: el, isIntersecting: true }]);
    expect(anim.playState).toBe("running");
    io.fire([{ target: el, isIntersecting: false }]);
    expect(anim.playState).toBe("paused");
    expect(anim.currentTime).toBe(0);
    expect(fake.calls).toEqual(["pause", "play", "pause"]);
    expect(io.disconnected).toBe(false);
    io.fire([{ target: el, isIntersecting: true }]);
    expect(anim.playState).toBe("running");
    expect(fake.calls).toEqual(["pause", "play", "pause", "play"]);
  });

  it("removal cancels the animation and disconnects the observer", async () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "in-view" } }));
    FakeIO.instances[0].fire([{ target: el, isIntersecting: true }]);
    expect(anim.playState).toBe("running");
    el.remove();
    FakeIO.instances[0].fire([{ target: el, isIntersecting: false }]);
    expect(anim.playState).toBe("idle");
    expect(FakeIO.instances[0].disconnected).toBe(true);
    // A cancelled animation rejects `finished` with the platform
    // AbortError (spec §6: removal cancels the animation and
    // `finished` rejects with the platform's own AbortError — a
    // native `Animation.finished` cannot express a library
    // error shape, so no `ANIMIN_UNSUPPORTED` wrapper is used).
    await expect(anim.finished).rejects.toThrow();
  });

  it("cancel() disconnects the observer", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "in-view" } }));
    anim.cancel();
    expect(FakeIO.instances[0].disconnected).toBe(true);
  });

  it("without IntersectionObserver it plays immediately, with a warning", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "in-view" } }));
    expect(anim.playState).toBe("running");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("IntersectionObserver"),
    );
  });

  it("one observer per element for multi-target configs", () => {
    const a = div("a");
    const b = div("b");
    animin([a, b], fade600({ trigger: { type: "in-view" } }));
    expect(FakeIO.instances).toHaveLength(2);
    expect(FakeIO.instances[0].observed).toEqual([a]);
    expect(FakeIO.instances[1].observed).toEqual([b]);
    FakeIO.instances[0].fire([{ target: a, isIntersecting: true }]);
    expect(animOf(a).playState).toBe("running");
    expect(animOf(b).playState).toBe("paused");
    FakeIO.instances[1].fire([{ target: b, isIntersecting: true }]);
    expect(animOf(b).playState).toBe("running");
  });
});

describe("hover / focus", () => {
  it("hover plays on enter, reverses on leave", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "hover" } }));
    el.dispatchEvent(new Event("pointerenter"));
    expect(anim.playState).toBe("running");
    el.dispatchEvent(new Event("pointerleave"));
    expect(animOf(el).calls).toEqual(["pause", "play", "reverse"]);
  });

  it("hover with reverse: false completes and holds its end state", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "hover", reverse: false },
    }));
    el.dispatchEvent(new Event("pointerenter"));
    el.dispatchEvent(new Event("pointerleave"));
    expect(animOf(el).calls).toEqual(["pause", "play"]);
    expect(anim.playState).toBe("running");
  });

  it("a plain tap fires enter + leave immediately and reverses", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "hover" } }));
    el.dispatchEvent(new Event("pointerenter"));
    el.dispatchEvent(new Event("pointerleave"));
    expect(animOf(el).calls).toEqual(["pause", "play", "reverse"]);
  });

  it("leave before enter never reverses an idle animation", () => {
    const el = div("a");
    animin(el, fade600({ trigger: { type: "hover" } }));
    el.dispatchEvent(new Event("pointerleave"));
    expect(animOf(el).calls).toEqual(["pause"]);
  });

  it("focus plays on focus, reverses on blur", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "focus" } }));
    el.dispatchEvent(new Event("focus"));
    expect(anim.playState).toBe("running");
    el.dispatchEvent(new Event("blur"));
    expect(animOf(el).calls).toEqual(["pause", "play", "reverse"]);
  });

  it("focus with reverse: false holds on blur", () => {
    const el = div("a");
    animin(el, fade600({ trigger: { type: "focus", reverse: false } }));
    el.dispatchEvent(new Event("focus"));
    el.dispatchEvent(new Event("blur"));
    expect(animOf(el).calls).toEqual(["pause", "play"]);
  });
});

describe("click", () => {
  it("does not play until clicked; a second click restarts", () => {
    const el = div("a");
    const anim = animin(el, fade600({ trigger: { type: "click" } }));
    expect(anim.playState).toBe("paused");
    el.dispatchEvent(new Event("click"));
    expect(anim.playState).toBe("running");
    expect(animOf(el).calls).toEqual(["pause", "play"]);
    el.dispatchEvent(new Event("click"));
    // Restart reuses the same animation (currentTime = 0, not a
    // cancel — the trigger must stay wired) — no second animate().
    expect(animateCalls).toHaveLength(1);
    expect(anim.currentTime).toBe(0);
    expect(animOf(el).calls).toEqual(["pause", "play", "play"]);
  });

  it("interrupt: finish finishes-then-restarts on the second click", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "click" },
      interrupt: "finish",
    }));
    el.dispatchEvent(new Event("click"));
    el.dispatchEvent(new Event("click"));
    expect(animOf(el).calls).toEqual(["pause", "play", "finish", "play"]);
    expect(anim.playState).toBe("running");
  });
});

describe("event", () => {
  it("plays on the named event on the target itself", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "event", name: "reveal" },
    }));
    expect(anim.playState).toBe("paused");
    el.dispatchEvent(new CustomEvent("reveal"));
    expect(anim.playState).toBe("running");
    el.dispatchEvent(new CustomEvent("other"));
    expect(animOf(el).calls).toEqual(["pause", "play"]);
  });

  it("plays on document when target is document", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "event", name: "reveal", target: "document" },
    }));
    document.dispatchEvent(new CustomEvent("reveal"));
    expect(anim.playState).toBe("running");
  });

  it("detail.animin overrides apply for that run only", () => {
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "event", name: "reveal" },
    }));
    el.dispatchEvent(new CustomEvent("reveal", {
      detail: { animin: { duration: 300 } },
    }));
    // A fresh animation for the override run (the setup-time one is
    // retired per the interrupt rule); the override run is 300 ms.
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls[1].options.duration).toBe(300);
    expect(animOf(el).calls).toEqual(["pause", "cancel"]);
    // A later event with no overrides re-runs the live animation —
    // no third animate(), and the base duration is what it is.
    el.dispatchEvent(new CustomEvent("reveal"));
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls[1].anim.calls).toEqual(["pause", "play", "play"]);
    expect(anim).toBeDefined();
  });

  it("a preset parameter is a usable override key", () => {
    // Pinned at the merge level: the event-level override path is
    // covered above. (Step 9: preset configs do run through `animin()`
    // now — the resolver is wired in — but the merge itself is what
    // this test pins.)
    const base = { preset: "fade", direction: "top", duration: 600 };
    const merged = mergeEventOverrides(base, { distance: "40px" });
    expect(merged).toEqual({
      preset: "fade", direction: "top",
      duration: 600,
      distance: "40px",
    });
    expect(base).toEqual({ preset: "fade", direction: "top", duration: 600 });
  });

  it("an unknown override key is ignored with a console.warn", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = div("a");
    const anim = animin(el, fade600({
      trigger: { type: "event", name: "reveal" },
    }));
    el.dispatchEvent(new CustomEvent("reveal", {
      detail: { animin: { bogus: 1 } },
    }));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("bogus"));
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].options.duration).toBe(600);
    expect(anim.playState).toBe("running");
  });

  it("an invalid override value is dropped with a warn; the base config runs", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = div("a");
    animin(el, fade600({ trigger: { type: "event", name: "reveal" } }));
    el.dispatchEvent(new CustomEvent("reveal", {
      detail: { animin: { duration: 999999 } },
    }));
    expect(warn).toHaveBeenCalled();
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].options.duration).toBe(600);
  });
});

describe("mergeEventOverrides", () => {
  it("returns the base config unchanged when there is nothing usable", () => {
    const base = fade600();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(mergeEventOverrides(base, { bogus: 1 })).toBe(base);
    expect(mergeEventOverrides(base, "not-an-object")).toBe(base);
    expect(mergeEventOverrides(base, undefined)).toBe(base);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("bogus"));
  });

  it("never lets trigger / target / steps be overridden per-run", () => {
    const base = fade600();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      mergeEventOverrides(base, {
        trigger: { type: "manual" },
        target: "#x",
        steps: [],
      }),
    ).toBe(base);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("trigger"),
    );
  });

  it("merges a valid override into a new config, leaving the base alone", () => {
    const base = fade600();
    const merged = mergeEventOverrides(base, { duration: 300 });
    expect(merged).not.toBe(base);
    expect(merged.duration).toBe(300);
    expect(base.duration).toBe(600);
  });

  it("drops an invalid value and returns the base config", () => {
    const base = fade600();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(mergeEventOverrides(base, { duration: 999999 })).toBe(base);
    expect(warn).toHaveBeenCalled();
  });

  it("keeps the valid keys when one key is dropped", () => {
    const base = fade600({ iterations: 3 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const merged = mergeEventOverrides(base, {
      duration: 300,
      iterations: -1,
    });
    expect(merged.duration).toBe(300);
    // The dropped override must not clobber the base's own value.
    expect(merged.iterations).toBe(3);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("iterations"));
  });
});

describe("sequence triggers", () => {
  const twoSteps = () => [
    { target: "#a", config: fade600() },
    { target: "#b", config: fade600() },
  ];

  it("no trigger stays paused (step-5 behaviour)", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps());
    expect(tl.animations.every((a) => a.playState === "paused")).toBe(true);
  });

  it("explicit load auto-plays the timeline", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps(), { trigger: { type: "load" } });
    expect(tl.animations.every((a) => a.playState === "running")).toBe(true);
  });

  it("in-view fires the whole timeline on entry; tl.cancel() disconnects it", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps(), { trigger: { type: "in-view" } });
    expect(tl.animations.every((a) => a.playState === "paused")).toBe(true);
    expect(FakeIO.instances).toHaveLength(1);
    // Wired to the first step's first element.
    expect(FakeIO.instances[0].observed[0].id).toBe("a");
    FakeIO.instances[0].fire([
      { target: document.getElementById("a")!, isIntersecting: true },
    ]);
    expect(tl.animations.every((a) => a.playState === "running")).toBe(true);
    tl.cancel();
    expect(FakeIO.instances[0].disconnected).toBe(true);
  });

  it("in-view wires to options.target when it names an element", () => {
    const wrap = div("wrap");
    div("a");
    div("b");
    sequence(twoSteps(), {
      target: wrap,
      trigger: { type: "in-view" },
    });
    expect(FakeIO.instances[0].observed).toEqual([wrap]);
  });

  it("hover plays on enter, reverses on leave — never before it starts", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps(), { trigger: { type: "hover" } });
    const triggerEl = document.getElementById("a")!;
    triggerEl.dispatchEvent(new Event("pointerleave"));
    expect(
      tl.animations.every(
        (a) => (a as unknown as FakeAnimation).calls.length === 1,
      ),
    ).toBe(true);
    triggerEl.dispatchEvent(new Event("pointerenter"));
    expect(tl.animations.every((a) => a.playState === "running")).toBe(true);
    triggerEl.dispatchEvent(new Event("pointerleave"));
    expect(
      tl.animations.every((a) =>
        (a as unknown as FakeAnimation).calls.includes("reverse"),
      ),
    ).toBe(true);
  });

  it("click plays on click; a second click restarts the timeline", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps(), { trigger: { type: "click" } });
    const triggerEl = document.getElementById("a")!;
    expect(tl.animations.every((a) => a.playState === "paused")).toBe(true);
    triggerEl.dispatchEvent(new Event("click"));
    expect(tl.animations.every((a) => a.playState === "running")).toBe(true);
    triggerEl.dispatchEvent(new Event("click"));
    expect(animateCalls).toHaveLength(2);
    expect(
      tl.animations.every(
        (a) =>
          (a as unknown as FakeAnimation).calls.filter((c) => c === "play")
            .length === 2 && a.currentTime === 0,
      ),
    ).toBe(true);
  });

  it("a second click restarts even a step that already finished (#66)", () => {
    div("a");
    div("b");
    const tl = sequence(twoSteps(), { trigger: { type: "click" } });
    const triggerEl = document.getElementById("a")!;
    triggerEl.dispatchEvent(new Event("click"));
    tl.animations[0].finish();
    triggerEl.dispatchEvent(new Event("click"));
    // The restart reuses the same animations — no second animate().
    expect(animateCalls).toHaveLength(2);
    expect(
      tl.animations.every(
        (a) =>
          (a as unknown as FakeAnimation).calls.filter((c) => c === "play")
            .length === 2 && a.currentTime === 0,
      ),
    ).toBe(true);
  });

  it("a second click with interrupt: finish finishes-then-restarts (#66)", () => {
    div("a");
    div("b");
    const tl = sequence(
      [
        { target: "#a", config: fade600({ interrupt: "finish" }) },
        { target: "#b", config: fade600({ interrupt: "finish" }) },
      ],
      { trigger: { type: "click" } },
    );
    const triggerEl = document.getElementById("a")!;
    triggerEl.dispatchEvent(new Event("click"));
    triggerEl.dispatchEvent(new Event("click"));
    expect(animateCalls).toHaveLength(2);
    expect(
      tl.animations.every(
        (a) =>
          (a as unknown as FakeAnimation).calls.filter((c) => c === "play")
            .length === 2 &&
          a.currentTime === 0 &&
          a.playState === "running",
      ),
    ).toBe(true);
    expect(
      (tl.animations[0] as unknown as FakeAnimation).calls,
    ).toContain("finish");
  });
});
