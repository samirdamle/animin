// @vitest-environment jsdom
// Core-alone registry behaviour (spec §13, §15).
//
// This file deliberately does NOT import the presets entry — it pins
// what core alone can and cannot do. The catalogue data is excluded
// from the core bundle, so `import { animin } from "@samirdamle/animin"`
// alone resolves no preset names: `animin()`, `compile()` and
// `preset()` all report ANIMIN_UNKNOWN_PRESET until the presets entry
// (or an individual preset module) is imported first. Step 12's README
// must lead with that import.
//
// A custom registration still works from core alone — the registry is
// in core; only the catalogue data is separate.
import { beforeEach, describe, expect, it } from "vitest";
import {
  AniminError,
  animin,
  compile,
  isRegisteredPreset,
  preset,
  registerPreset,
  resolvePreset,
  validate,
} from "../src/index";
import type { PresetDefinition } from "../src/index";

/** The AniminError code a call throws, or undefined when it does not throw. */
function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return (e as AniminError).code;
  }
  return undefined;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("core alone resolves no preset names", () => {
  it("preset() throws ANIMIN_UNKNOWN_PRESET for a built-in name", () => {
    expect(isRegisteredPreset("fade")).toBe(false);
    let error: unknown;
    try {
      preset("fade");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AniminError);
    expect((error as AniminError).code).toBe("ANIMIN_UNKNOWN_PRESET");
  });

  it("compile() without a resolver throws for a built-in name", () => {
    expect(errorCode(() => compile({ preset: "fade", direction: "top" }))).toBe(
      "ANIMIN_UNKNOWN_PRESET",
    );
  });

  it("animin() throws for a built-in name", () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect(errorCode(() => animin(el, { preset: "fade", direction: "top" }))).toBe(
      "ANIMIN_UNKNOWN_PRESET",
    );
  });

  it("assemble throws too — its children are directional fade", () => {
    const wrap = document.createElement("div");
    wrap.innerHTML = "<span>one</span><span>two</span>";
    document.body.append(wrap);
    expect(errorCode(() => animin(wrap, { preset: "assemble" }))).toBe(
      "ANIMIN_UNKNOWN_PRESET",
    );
  });

  it("validate() still accepts built-in names — validation is name-based, not registry-based", () => {
    expect(validate({ preset: "fade", direction: "top" }).valid).toBe(true);
  });
});

describe("custom registration works from core alone", () => {
  it("a custom preset resolves through compile() once registered", () => {
    const def: PresetDefinition = {
      name: "my-fade",
      effects: [{ name: "opacity", from: 0, to: 1 }],
      defaults: { duration: 500, easing: "smooth" },
    };
    registerPreset("my-fade", def);
    expect(preset("my-fade")).toBe(def);
    expect(isRegisteredPreset("my-fade")).toBe(true);
    expect(resolvePreset("my-fade")).toBe(def);
    const c = compile({ preset: "my-fade" }, resolvePreset);
    expect(c.timing.duration).toBe(500);
  });
});
