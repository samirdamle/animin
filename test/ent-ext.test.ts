// @vitest-environment jsdom
// #162: enter/exit spelling — string flags `ent`/`ext` (was
// `ent`/`out`), JS/attribute mode "enter" | "exit" (was "in"/"out").
// No aliases: old spellings reject naming the replacement on every
// surface. Semantics unchanged: keyframes byte-identical.
import { describe, expect, it } from "vitest";
import { compile, parseEffect, resolvePreset, stringifyEffect, validate } from "../src/index";
import { parseAttributes, parseSequenceString } from "../src/scan";
import type { AnimationConfig } from "../src/index";
import "../src/presets/index";

const cfg = (s: string): AnimationConfig => parseEffect(s) as AnimationConfig;
const err = (s: string): string => {
  try {
    parseEffect(s);
  } catch (e) {
    const x = e as { message: string; fix?: string };
    return x.message + " " + (x.fix ?? "");
  }
  throw new Error(`expected "${s}" to reject`);
};
const el = (html: string): Element => {
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  return wrap.firstElementChild!;
};

describe("ent/ext flags (#162)", () => {
  it("ent parses to mode enter, ext to mode exit", () => {
    expect(cfg("zoom ent").mode).toBe("enter");
    expect(cfg("zoom ext").mode).toBe("exit");
    expect(cfg("fade ext dir:br dst:120").mode).toBe("exit");
  });

  it("canonical ID: ext shown, ent (the default) omitted", () => {
    expect(stringifyEffect({ preset: "zoom", mode: "exit" })).toBe("zoom ext");
    expect(stringifyEffect({ preset: "zoom", mode: "enter" })).toBe("zoom");
    expect(stringifyEffect({ preset: "zoom" })).toBe("zoom");
    expect(stringifyEffect(cfg("zoom ext dur:2000 org:br"))).toBe(
      "zoom ext dur:2000 org:br",
    );
    expect(stringifyEffect(cfg("zoom ent scl:1.5"))).toBe("zoom scl:1.5");
  });

  it("round-trip: parse(stringify(c)) keeps mode", () => {
    // exit survives the round-trip; enter is the default, so the
    // canonical ID omits it and parse leaves mode unset (= enter).
    const exitCfg: AnimationConfig = { preset: "fade", mode: "exit", direction: "br", distance: 40 };
    expect(cfg(stringifyEffect(exitCfg))).toMatchObject({ mode: "exit" });
    const enterCfg: AnimationConfig = { preset: "fade", mode: "enter", direction: "br", distance: 40 };
    expect(cfg(stringifyEffect(enterCfg)).mode).toBeUndefined();
  });

  it("old flag `out` rejects with did-you-mean ext, whole string fails", () => {
    expect(err("zoom out")).toMatch(/unknown flag "out" — did you mean "ext"\?/);
    expect(err("fade out dir:br")).toMatch(/did you mean "ext"/);
    expect(parseSequenceString("fade | zoom out").error).toMatch(
      /did you mean "ext"/,
    );
    expect(parseSequenceString("zoom out").config).toBeUndefined();
  });

  it("duplicate ent/ext rejects", () => {
    expect(err("fade ent ext")).toMatch(/duplicate flag "ext"/);
    expect(err("fade ext ent")).toMatch(/duplicate flag "ent"/);
  });

  it("ent/ext on direction-neutral presets still reject (#120)", () => {
    expect(err("pulse ext")).toMatch(/direction-neutral|no mode/);
    expect(err("pulse ent")).toMatch(/direction-neutral|no mode/);
  });
});

describe('mode "enter" | "exit" (#162)', () => {
  it("accepts enter/exit, rejects in/out naming the replacement", () => {
    expect(validate({ preset: "zoom", mode: "enter" }).valid).toBe(true);
    expect(validate({ preset: "zoom", mode: "exit" }).valid).toBe(true);
    const inErr = validate({ preset: "zoom", mode: "in" as never });
    expect(inErr.valid).toBe(false);
    expect(inErr.errors[0].field).toBe("mode");
    expect(inErr.errors[0].fix).toMatch(/mode: "enter"/);
    const outErr = validate({ preset: "zoom", mode: "out" as never });
    expect(outErr.valid).toBe(false);
    expect(outErr.errors[0].fix).toMatch(/mode: "exit"/);
  });

  it("attribute surface: data-animin-mode enter/exit only", () => {
    const ok = parseAttributes(
      el(`<div data-animin="zoom" data-animin-mode="exit"></div>`),
    );
    expect(ok.errors).toEqual([]);
    expect(ok.config.mode).toBe("exit");
    const bad = parseAttributes(
      el(`<div data-animin="zoom" data-animin-mode="out"></div>`),
    );
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.errors[0].fix).toMatch(/mode: "exit"/);
    const badIn = parseAttributes(
      el(`<div data-animin="zoom" data-animin-mode="in"></div>`),
    );
    expect(badIn.errors[0].fix).toMatch(/mode: "enter"/);
  });

  it("semantics unchanged: enter ≡ default, exit inverts, durations 600/400", () => {
    const natural = compile({ preset: "zoom" }, resolvePreset);
    const enter = compile({ preset: "zoom", mode: "enter" }, resolvePreset);
    const exit = compile({ preset: "zoom", mode: "exit" }, resolvePreset);
    expect(enter.keyframes).toEqual(natural.keyframes);
    expect(enter.timing.duration).toBe(600);
    expect(exit.timing.duration).toBe(400);
    expect(exit.keyframes).not.toEqual(natural.keyframes);
    // Exit is the exact reverse of enter (Rule M inversion).
    expect(exit.keyframes[0]).toMatchObject({
      opacity: enter.keyframes[enter.keyframes.length - 1].opacity,
    });
  });

  it("string ≡ object: zoom ext compiles identically to mode exit", () => {
    expect(compile(cfg("zoom ext"), resolvePreset)).toEqual(
      compile({ preset: "zoom", mode: "exit" }, resolvePreset),
    );
    expect(compile(cfg("zoom ent scl:1.5"), resolvePreset)).toEqual(
      compile({ preset: "zoom", mode: "enter", scale: 1.5 }, resolvePreset),
    );
  });
});
