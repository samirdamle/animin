// @vitest-environment jsdom
// Playback + composition tests (spec §5, §9.1, §9.2).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`) records
// every `animate()` call and models the platform contract (play states,
// `finished`, `cancel`/`finish` events) without advancing time. Nothing
// here asserts how motion looks — only that the right keyframes, timing,
// and control calls reach the right elements in the right order.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { animin, sequence, totalDuration } from "../src/index";
import { AniminError } from "../src/index";
import {
  animateCalls,
  installWaapi,
  resetWaapi,
  uninstallWaapi,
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

beforeEach(() => {
  document.body.innerHTML = "";
  resetWaapi();
  installWaapi();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("animin()", () => {
  it("plays immediately with the compiled keyframes and timing", () => {
    const el = div("a");
    const anim = animin(el, fade600());
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].target).toBe(el);
    expect(animateCalls[0].keyframes).toEqual([
      { offset: 0, opacity: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { offset: 1, opacity: 1 },
    ]);
    // The animation-level easing is linear (§4.3, #94): the easing
    // rides the keyframes, so the run's easing is read off the first
    // keyframe's segment easing, not the options.
    expect(animateCalls[0].options).toMatchObject({
      duration: 600,
      delay: 0,
      easing: "linear",
      iterations: 1,
      direction: "normal",
      fill: "both",
    });
    expect(anim.playState).toBe("running");
    expect(anim).toBe(animateCalls[0].anim as unknown as Animation);
  });

  it("writes the compiled --an-* variables on the target", () => {
    const el = div("a");
    animin(el, fade600());
    expect(el.style.getPropertyValue("--an-duration")).toBe("600ms");
    expect(el.style.getPropertyValue("--an-delay")).toBe("0ms");
  });

  it("returns the first animation when several targets share one config", () => {
    const a = div("a");
    const b = div("b");
    const anim = animin([a, b], fade600());
    expect(animateCalls).toHaveLength(2);
    expect(anim).toBe(animateCalls[0].anim as unknown as Animation);
    expect(animateCalls[1].target).toBe(b);
  });

  it("resolves a selector, and falls back to config.target", () => {
    div("a");
    div("b");
    const anim = animin("#a", fade600());
    expect(animateCalls[0].target.id).toBe("a");
    resetWaapi();
    const anim2 = animin(undefined as unknown as string, {
      ...fade600(),
      target: "#b",
    });
    expect(animateCalls[0].target.id).toBe("b");
    expect(anim2).toBeDefined();
    expect(anim).toBeDefined();
  });

  it("fails with ANIMIN_UNKNOWN_TARGET for an empty match", () => {
    expect(() => animin("#nope", fade600())).toThrowError(AniminError);
    try {
      animin("#nope", fade600());
    } catch (e) {
      expect((e as AniminError).code).toBe("ANIMIN_UNKNOWN_TARGET");
      expect((e as AniminError).field).toBe("target");
      expect((e as AniminError).fix).toContain("#nope");
    }
    expect(() => animin([], fade600())).toThrowError(AniminError);
    expect(() =>
      animin(42 as unknown as string, fade600()),
    ).toThrowError(AniminError);
  });

  it("throws the first validation error", () => {
    const el = div("a");
    expect(() => animin(el, { duration: 999999 } as never)).toThrowError(
      AniminError,
    );
    expect(animateCalls).toHaveLength(0);
  });

  it("rejects a sequence config — use sequence() for steps", () => {
    const el = div("a");
    expect(() =>
      animin(el, { steps: [{ config: fade600() }] } as never),
    ).toThrowError(/sequence\(\)/);
  });

  it("cancels the running animation by default on re-play", () => {
    const el = div("a");
    const first = animin(el, fade600());
    const second = animin(el, fade600({ duration: 300 }));
    expect(animateCalls[0].anim.calls).toContain("cancel");
    expect(first.playState).toBe("idle");
    expect(second.playState).toBe("running");
    expect(animateCalls).toHaveLength(2);
  });

  it('finishes the running animation with interrupt: "finish"', () => {
    const el = div("a");
    const first = animin(el, fade600());
    animin(el, fade600({ interrupt: "finish" }));
    expect(animateCalls[0].anim.calls).toContain("finish");
    expect(first.playState).toBe("finished");
  });

  it("does not interrupt a finished animation", () => {
    const el = div("a");
    const first = animin(el, fade600());
    animateCalls[0].anim.finish();
    const callsBefore = [...animateCalls[0].anim.calls];
    animin(el, fade600());
    // The only "finish" is the one this test called itself.
    expect(animateCalls[0].anim.calls).toEqual(callsBefore);
    expect(first.playState).toBe("finished");
  });

  it("sets fill-box + centered origin for SVG transform targets, and restores them on cancel", () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = document.getElementById("p") as unknown as HTMLElement;
    const anim = animin(path, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
    });
    expect(path.style.getPropertyValue("transform-box")).toBe("fill-box");
    expect(path.style.getPropertyValue("transform-origin")).toBe("center");
    anim.cancel();
    expect(path.style.getPropertyValue("transform-box")).toBe("");
    expect(path.style.getPropertyValue("transform-origin")).toBe("");
  });

  it("leaves transform-box alone for HTML targets", () => {
    const el = div("a");
    animin(el, {
      effects: [{ name: "scale", from: 0.5, to: 1 }],
      duration: 600,
    });
    expect(el.style.getPropertyValue("transform-box")).toBe("");
  });

  it('measures stroke-dashoffset "length" at play time', () => {
    document.body.innerHTML =
      '<svg><path id="p" d="M0 0h10v10H0z"/></svg>';
    const path = document.getElementById("p") as unknown as HTMLElement;
    (path as unknown as { getTotalLength: () => number }).getTotalLength =
      () => 120;
    animin(path, {
      effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
      duration: 600,
    });
    const kf = animateCalls[0].keyframes;
    expect(kf[0]["strokeDashoffset"]).toBe(120);
    expect(kf[1]["strokeDashoffset"]).toBe(0);
    expect(path.style.getPropertyValue("stroke-dasharray")).toBe("120");
  });

  it('fails ANIMIN_UNSUPPORTED when "length" cannot be measured', () => {
    const el = div("a");
    expect(() =>
      animin(el, {
        effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
        duration: 600,
      }),
    ).toThrowError(AniminError);
    try {
      animin(el, {
        effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
        duration: 600,
      });
    } catch (e) {
      expect((e as AniminError).code).toBe("ANIMIN_UNSUPPORTED");
    }
  });

  it("applies the end state immediately without WAAPI (§9.4)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    uninstallWaapi();
    const el = div("a");
    const anim = animin(el, fade600());
    expect(animateCalls).toHaveLength(0);
    expect(el.style.opacity).toBe("1");
    await expect(anim.finished).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    // Second call: the warning is once per page load.
    animin(el, fade600());
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("sequence()", () => {
  it("creates animations paused; play() starts them", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    expect(tl.animations).toHaveLength(2);
    expect(tl.animations[0].playState).toBe("paused");
    expect(tl.animations[1].playState).toBe("paused");
    tl.play();
    expect(tl.animations[0].playState).toBe("running");
    expect(tl.animations[1].playState).toBe("running");
  });

  it("computes totalDuration for serial and parallel (Rule L)", () => {
    const steps = [
      { config: fade600() },
      { config: fade600({ delay: 100 }) },
    ];
    expect(totalDuration({ steps, mode: "serial" })).toBe(1300);
    expect(totalDuration({ steps, mode: "parallel" })).toBe(700);
    const tl = sequence(steps, { target: div("a") });
    expect(tl.totalDuration).toBe(1300);
    const tlp = sequence(steps, { mode: "parallel", target: div("b") });
    expect(tlp.totalDuration).toBe(700);
  });

  it("schedules serial steps with their delays, and honours at", () => {
    div("a");
    const tl = sequence(
      [
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600({ delay: 100 }) },
      ],
      {},
    );
    expect(animateCalls[0].options.delay).toBe(0);
    expect(animateCalls[1].options.delay).toBe(700);
    expect(tl.totalDuration).toBe(1300);

    resetWaapi();
    const tl2 = sequence([
      { target: "#a", config: fade600(), at: 500 },
      { target: "#a", config: fade600() },
    ]);
    expect(animateCalls[0].options.delay).toBe(500);
    expect(animateCalls[1].options.delay).toBe(1100);
    expect(tl2.totalDuration).toBe(1700);
  });

  it("schedules parallel steps with at + stagger offsets", () => {
    div("a");
    const tl = sequence(
      [
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600() },
      ],
      { mode: "parallel", stagger: { gap: 100 } },
    );
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 100, 200]);
    expect(tl.totalDuration).toBe(800);
  });

  it("staggers elements within a step by from (first/last/center/edges)", () => {
    const ids = ["a", "b", "c"];
    ids.forEach((id) => div(id));
    const sel = "#a, #b, #c";
    const delays = (from: string) => {
      resetWaapi();
      sequence([{ target: sel, config: fade600() }], {
        stagger: { gap: 80, from: from as never },
      });
      return animateCalls.map((c) => c.options.delay);
    };
    expect(delays("first")).toEqual([0, 80, 160]);
    expect(delays("last")).toEqual([160, 80, 0]);
    expect(delays("center")).toEqual([80, 0, 80]);
    expect(delays("edges")).toEqual([0, 80, 0]);
    // Five elements, center: offsets 2, 1, 0, 1, 2.
    ["d", "e"].forEach((id) => div(id));
    resetWaapi();
    sequence([{ target: "#a, #b, #c, #d, #e", config: fade600() }], {
      stagger: { gap: 80, from: "center" },
    });
    expect(animateCalls.map((c) => c.options.delay)).toEqual([
      160, 80, 0, 80, 160,
    ]);
  });

  it("counts a staggered multi-target step's tail in totalDuration and in the serial slot (Rule L, #49)", () => {
    // Same defect as the assemble expansion, fixed the same way: a step
    // finishes when its last element finishes. Before #49 the span was
    // scheduled but never counted, so the tail ran past totalDuration
    // and past the next serial step's start.
    const ids = ["a", "b", "c"];
    ids.forEach((id) => div(id));
    div("d");
    const steps = [
      { target: "#a, #b, #c", config: fade600() },
      { target: "#d", config: fade600() },
    ];
    const tl = sequence(steps, { stagger: { gap: 80 } });
    // Step 0's last element starts at 160 and runs 600 ms, so step 0
    // finishes at 760; step 1 starts at 760 plus its own stagger
    // offset (1 × 80) = 840.
    expect(animateCalls.map((c) => c.options.delay)).toEqual([
      0, 80, 160, 840,
    ]);
    expect(tl.totalDuration).toBe(1440);
    // The pure computation still counts step-level stagger only.
    expect(totalDuration({ steps, stagger: { gap: 80 } })).toBe(1280);
    // Parallel: the max of the step's tail (760) and the other step (680).
    resetWaapi();
    const tlp = sequence(steps, { mode: "parallel", stagger: { gap: 80 } });
    expect(tlp.totalDuration).toBe(760);
  });

  it("applies sequence-level stagger across serial steps (Rule K)", () => {
    div("a");
    const tl = sequence(
      [
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600() },
      ],
      { stagger: { gap: 100 } },
    );
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 700, 1500]);
    expect(tl.totalDuration).toBe(2100);
  });

  it("treats a nested sequence as one step of its own total duration", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      {
        config: {
          steps: [
            { target: "#a", config: fade600() },
            { target: "#a", config: fade600() },
          ],
          mode: "serial",
        },
      },
    ]);
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 600, 1200]);
    expect(tl.totalDuration).toBe(1800);
    expect(tl.animations).toHaveLength(3);
  });

  it("uses options.target for steps that omit one", () => {
    const el = div("a");
    const tl = sequence([{ config: fade600() }], { target: el });
    expect(animateCalls[0].target).toBe(el);
    expect(tl.animations).toHaveLength(1);
  });

  it("delegates play/pause/cancel/finish to the native animations", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    tl.pause();
    expect(tl.animations.every((a) => a.playState === "paused")).toBe(true);
    tl.play();
    tl.cancel();
    expect(tl.animations.every((a) => a.playState === "idle")).toBe(true);
    tl.play();
    tl.finish();
    expect(tl.animations.every((a) => a.playState === "finished")).toBe(true);
  });

  it("reverses in reverse step order for serial, step order for parallel", () => {
    div("a");
    const order: string[] = [];
    const mk = (mode: "serial" | "parallel") => {
      resetWaapi();
      order.length = 0;
      const tl = sequence(
        [
          { target: "#a", config: fade600() },
          { target: "#a", config: fade600() },
        ],
        { mode },
      );
      tl.animations.forEach((a, i) => {
        const orig = a.reverse.bind(a);
        (a as unknown as { reverse: () => void }).reverse = () => {
          order.push(String(i));
          orig();
        };
      });
      tl.reverse();
      return [...order];
    };
    expect(mk("serial")).toEqual(["1", "0"]);
    expect(mk("parallel")).toEqual(["0", "1"]);
  });

  it("finished resolves when all steps finish, and settles on cancel", async () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    const done = tl.finished;
    tl.animations.forEach((a) => a.finish());
    await expect(done).resolves.toBeUndefined();

    resetWaapi();
    const tl2 = sequence([{ target: "#a", config: fade600() }]);
    tl2.play();
    const done2 = tl2.finished;
    tl2.cancel();
    await expect(done2).resolves.toBeUndefined();
  });

  it("fails validation for an empty step list", () => {
    expect(() => sequence([])).toThrowError(AniminError);
    expect(animateCalls).toHaveLength(0);
  });

  it("does not interrupt steps of the same timeline on one target", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    expect(animateCalls[0].anim.calls).not.toContain("cancel");
    expect(animateCalls[0].anim.calls).not.toContain("finish");
  });

  it("Timeline.play() interrupts a running standalone animation", () => {
    const el = div("a");
    const solo = animin(el, fade600());
    const tl = sequence([{ target: "#a", config: fade600() }]);
    tl.play();
    expect(animateCalls[0].anim.calls).toContain("cancel");
    expect(solo.playState).toBe("idle");
    expect(tl.animations[0].playState).toBe("running");
  });
});

describe("Timeline.play() resumes; restart() replays (#66)", () => {
  const callsOf = (a: Animation) => (a as unknown as FakeAnimation).calls;
  const plays = (a: Animation) =>
    callsOf(a).filter((c) => c === "play").length;

  it("serial: pause mid-way, resume, finished steps do not replay", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    // Step 1 finishes (finish() seeks currentTime to its end, as the
    // platform does); step 2 is the in-flight step; step 3 has not
    // started — its delay is still pending.
    tl.animations[0].finish();
    expect(tl.animations[0].currentTime).toBe(600);
    tl.pause();
    // Pause holds the finished step at its end and flips its
    // playState to "paused" (platform rule) — only currentTime tells
    // it apart from the in-flight step.
    expect(tl.animations[0].currentTime).toBe(600);
    expect(tl.animations[1].playState).toBe("paused");
    tl.play();
    // Finished step 1: no second play call, held at its end — it did
    // not replay.
    expect(plays(tl.animations[0])).toBe(1);
    expect(tl.animations[0].currentTime).toBe(600);
    expect(tl.animations[0].playState).toBe("paused");
    // In-flight step 2 resumes; later step 3 keeps its schedule
    // (delay intact, plays from its current position).
    expect(plays(tl.animations[1])).toBe(2);
    expect(tl.animations[1].playState).toBe("running");
    expect(plays(tl.animations[2])).toBe(2);
    expect(tl.animations[2].playState).toBe("running");
    expect(animateCalls.map((c) => c.options.delay)).toEqual([0, 600, 1200]);
  });

  it("parallel: pause mid-way, resume, finished steps do not replay", () => {
    div("a");
    const tl = sequence(
      [
        { target: "#a", config: fade600() },
        { target: "#a", config: fade600() },
      ],
      { mode: "parallel" },
    );
    tl.play();
    tl.animations[0].finish();
    tl.pause();
    tl.play();
    expect(plays(tl.animations[0])).toBe(1);
    expect(tl.animations[0].currentTime).toBe(600);
    expect(plays(tl.animations[1])).toBe(2);
    expect(tl.animations[1].playState).toBe("running");
  });

  it("play() on a fully finished timeline is a no-op", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    tl.finish();
    expect(tl.animations.every((a) => a.playState === "finished")).toBe(true);
    tl.play();
    expect(tl.animations.every((a) => plays(a) === 1)).toBe(true);
    expect(tl.animations.every((a) => a.playState === "finished")).toBe(true);
  });

  it("restart() replays from the top, including finished steps", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    tl.animations[0].finish();
    tl.pause();
    tl.restart();
    expect(plays(tl.animations[0])).toBe(2);
    expect(tl.animations[0].currentTime).toBe(0);
    expect(tl.animations[0].playState).toBe("running");
    expect(plays(tl.animations[1])).toBe(2);
    expect(tl.animations[1].currentTime).toBe(0);
    expect(tl.animations[1].playState).toBe("running");
  });

  it("restart() on a fresh timeline replays the finished starting frame", () => {
    // The demo pattern (#66): build paused, finish the opening as the
    // resting state, then start from the top.
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.animations[0].finish();
    tl.restart();
    expect(plays(tl.animations[0])).toBe(1);
    expect(tl.animations[0].currentTime).toBe(0);
    expect(tl.animations[0].playState).toBe("running");
    expect(tl.animations[1].playState).toBe("running");
  });

  it("play() after cancel() still starts the timeline (idle is not finished)", () => {
    div("a");
    const tl = sequence([
      { target: "#a", config: fade600() },
      { target: "#a", config: fade600() },
    ]);
    tl.play();
    tl.cancel();
    expect(tl.animations.every((a) => a.playState === "idle")).toBe(true);
    tl.play();
    expect(tl.animations.every((a) => a.playState === "running")).toBe(true);
  });
});
