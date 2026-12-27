// @vitest-environment jsdom
// Nine-point directions (spec §8.6, #155): origin points, diagonal
// travel (Euclidean), reveal fronts, old-word equivalence, strict
// rejects, string/attribute surfaces.
import { beforeEach, describe, expect, it } from "vitest";
import { clearCompileCache, compile, resolvePreset, validate } from "../src/index";
import { parseAttributes, parseSequenceString } from "../src/scan";
import { maskProps } from "../src/primitives";
import "../src/presets/index";

const C = (cfg: Parameters<typeof compile>[0]) => compile(cfg, resolvePreset);
const kf = (cfg: Parameters<typeof compile>[0]) =>
  JSON.stringify(C(cfg).keyframes);
const D = Math.round(24 * Math.SQRT1_2 * 1e6) / 1e6;

beforeEach(() => clearCompileCache());

describe("origin points", () => {
  it.each([
    ["tl", "0% 0%"], ["tc", "50% 0%"], ["tr", "100% 0%"],
    ["ml", "0% 50%"], ["mc", "50% 50%"], ["mr", "100% 50%"],
    ["bl", "0% 100%"], ["bc", "50% 100%"], ["br", "100% 100%"],
  ])("zoom origin %s → %s", (org, css) => {
    expect(C({ preset: "zoom", origin: org }).origin).toBe(css);
  });
  it("explicit origin wins over page-turn hinge; hinge defaults ml/mr", () => {
    expect(C({ preset: "page-turn" }).origin).toBe("left center");
    expect(C({ preset: "page-turn", direction: "right" }).origin).toBe("right center");
    expect(C({ preset: "page-turn", origin: "br" }).origin).toBe("100% 100%");
  });
  it("CSS origin passes through untouched", () => {
    expect(C({ preset: "zoom", origin: "20% 80%" }).origin).toBe("20% 80%");
  });
});

describe("diagonal travel", () => {
  it("fade dir:br enter starts opposite at Euclidean components", () => {
    const s = kf({ preset: "fade", direction: "br", distance: 24 });
    expect(s).toContain(`translate(${-D}px, ${-D}px)`);
  });
  it("fade dir:br exit leaves toward br", () => {
    const s = kf({ preset: "fade", direction: "br", distance: 24, mode: "out" });
    expect(s).toContain(`translate(${D}px, ${D}px)`);
  });
  it("old words equal cardinal codes byte-for-byte", () => {
    for (const [word, code] of [["top", "tc"], ["bottom", "bc"], ["left", "ml"], ["right", "mr"]] as const) {
      expect(kf({ preset: "fade", direction: word, distance: 24 }))
        .toBe(kf({ preset: "fade", direction: code, distance: 24 }));
      expect(kf({ preset: "wipe", direction: word }))
        .toBe(kf({ preset: "wipe", direction: code }));
      expect(kf({ preset: "shake", direction: word }))
        .toBe(kf({ preset: "shake", direction: code }));
    }
  });
  it("shake diagonal peaks on both axes at dst/√2", () => {
    const peak = Math.round(8 * Math.SQRT1_2 * 1e6) / 1e6;
    expect(kf({ preset: "shake", direction: "tr" }))
      .toContain(`translate(${-peak}px, ${peak}px)`);
  });
  it("bounce diagonal peaks toward the corner", () => {
    const peak = Math.round(12 * Math.SQRT1_2 * 1e6) / 1e6;
    expect(kf({ preset: "bounce", direction: "bl" }))
      .toContain(`translate(${-peak}px, ${peak}px)`);
  });
  it("float gains direction; default unchanged", () => {
    expect(kf({ preset: "float", direction: "mr", distance: 10 }))
      .toContain("translate(10px, 0px)");
    const diag = Math.round(10 * Math.SQRT1_2 * 1e6) / 1e6;
    expect(kf({ preset: "float", direction: "br", distance: 10 }))
      .toContain(`translate(${diag}px, ${diag}px)`);
    expect(kf({ preset: "float" })).toContain("translate(0px, -10px)");
    expect(C({ preset: "float", direction: "br" }).timing.direction).toBe("alternate");
  });
  it("string distance scales diagonally via calc", () => {
    expect(kf({ preset: "fade", direction: "br", distance: "2em" }))
      .toContain(`calc(${-Math.SQRT1_2} * 2em)`);
  });
});

describe("reveal fronts", () => {
  it("wipe diagonal is a triangle clip polygon from the opposite corner", () => {
    const s = kf({ preset: "wipe", direction: "br" });
    expect(s).toContain("polygon(0% 0%, 0% 0%, 0% 0%)");
    expect(s).toContain("polygon(0% 0%, 200% 0%, 0% 200%)");
    const t = kf({ preset: "wipe", direction: "tl" });
    expect(t).toContain("polygon(100% 100%, -100% 100%, 100% -100%)");
  });
  it("gradient-fade diagonal mask travels to the corner", () => {
    const p = maskProps({ direction: "br", softness: 0.35, at: 0 });
    expect(p.maskImage).toContain("linear-gradient(to bottom right");
    expect(p.maskSize).toBe("135% 135%");
    const end = maskProps({ direction: "br", softness: 0.35, at: 1 });
    expect(end.maskPosition).toBe("0% 0%");
    const hide = maskProps({ direction: "tl", softness: 0.35, at: 0, hide: true });
    expect(hide.maskImage).toContain("linear-gradient(to top left");
  });
  it("gradient preset compiles diagonal; cardinal unchanged", () => {
    expect(kf({ preset: "gradient-fade", direction: "br" }))
      .toContain("to bottom right");
    expect(kf({ preset: "gradient-fade", direction: "bottom" }))
      .toBe(kf({ preset: "gradient-fade", direction: "bc" }));
  });
});

describe("validation + surfaces", () => {
  it("dir:mc and inapplicable directions reject", () => {
    expect(validate({ preset: "fade", direction: "mc" as never }).valid).toBe(false);
    expect(validate({ preset: "zoom", direction: "br" as never }).valid).toBe(false);
    expect(validate({ preset: "spin", direction: "br" as never }).valid).toBe(false);
    expect(validate({ preset: "page-turn", direction: "br" as never }).valid).toBe(false);
    expect(validate({ preset: "fade", direction: "xx" as never }).valid).toBe(false);
    expect(validate({ preset: "fade", direction: "BR" as never }).valid).toBe(true); // uppercase accepted
  });
  it("sequence string dir:/org: incl uppercase; mc/org errors strict", () => {
    const ok = parseSequenceString("zoom ent org:BR + fade dir:br dist:24");
    expect(ok.error).toBeUndefined();
    expect(JSON.stringify(ok.config)).toContain('"origin":"br"');
    expect(parseSequenceString("fade dir:mc").error).toContain("mc = no travel");
    expect(parseSequenceString("zoom org:xx").error).toContain("unknown origin");
    expect(parseSequenceString("zoom dir:br").error).toContain("does not apply");
    expect(parseSequenceString("spin dir:ml").error).toBeUndefined();
    expect(parseSequenceString("spin dir:br").error).toContain("does not apply");
  });
  it("attributes direction/origin codes parse + validate", () => {
    const el = document.createElement("div");
    el.setAttribute("data-animin", "zoom");
    el.setAttribute("data-animin-origin", "br");
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config.origin).toBe("br");
    const el2 = document.createElement("div");
    el2.setAttribute("data-animin", "fade");
    el2.setAttribute("data-animin-direction", "mc");
    expect(parseAttributes(el2).errors.length).toBeGreaterThan(0);
  });
});
