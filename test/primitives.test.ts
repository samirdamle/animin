// Primitive table tests (spec §4.1, §4.2, §16.2): the single mapping
// both paths read — names, identity defaults, rendering, variables,
// var references — plus compiler integration (locked transform order,
// var refs only at the from stop, WAAPI vs CSS names).
import { beforeEach, describe, expect, it } from "vitest";
import { clearCompileCache, compile } from "../src/index";
import {
  PRIMITIVES,
  TRANSFORM_DEFS,
  primitiveByCss,
  primitiveByWaapi,
} from "../src/primitives";
import type { AnimationConfig, PrimitiveName } from "../src/index";

beforeEach(() => {
  clearCompileCache();
});

describe("the table", () => {
  it("holds all nine primitives, in spec §4.1 order", () => {
    expect(Object.keys(PRIMITIVES)).toEqual([
      "opacity",
      "translate",
      "scale",
      "rotate",
      "filter",
      "clip-path",
      "stroke-dashoffset",
      "tilt",
      "mask",
    ]);
  });

  it("names each primitive's CSS and WAAPI property (one mapping, both paths)", () => {
    expect([
      ["opacity", "opacity", "opacity"],
      ["translate", "transform", "transform"],
      ["scale", "transform", "transform"],
      ["rotate", "transform", "transform"],
      ["filter", "filter", "filter"],
      ["clip-path", "clip-path", "clipPath"],
      ["stroke-dashoffset", "stroke-dashoffset", "strokeDashoffset"],
      ["tilt", "transform", "transform"],
      ["mask", "mask-image", "maskImage"],
    ]).toEqual(
      (Object.keys(PRIMITIVES) as PrimitiveName[]).map((n) => [
        n,
        PRIMITIVES[n].css,
        PRIMITIVES[n].waapi,
      ]),
    );
  });

  it("orders the transform primitives tilt → translate → rotate → scale", () => {
    expect(TRANSFORM_DEFS.map((d) => d.css)).toEqual([
      "transform",
      "transform",
      "transform",
      "transform",
    ]);
    expect([
      PRIMITIVES.tilt.transformOrder,
      PRIMITIVES.translate.transformOrder,
      PRIMITIVES.rotate.transformOrder,
      PRIMITIVES.scale.transformOrder,
    ]).toEqual([0, 1, 2, 3]);
    for (const n of ["opacity", "filter", "clip-path", "stroke-dashoffset"] as const) {
      expect(PRIMITIVES[n].transformOrder).toBeUndefined();
    }
  });

  it("carries the Rule F identity defaults", () => {
    expect(PRIMITIVES.opacity.identity).toBe(1);
    expect(PRIMITIVES.translate.identity).toEqual({ x: 0, y: 0 });
    expect(PRIMITIVES.scale.identity).toBe(1);
    expect(PRIMITIVES.rotate.identity).toBe(0);
    expect(PRIMITIVES.filter.identity).toEqual({ blur: 0, brightness: 1 });
    expect(PRIMITIVES["clip-path"].identity).toBe("inset(0)");
    expect(PRIMITIVES["stroke-dashoffset"].identity).toBe(0);
    expect(PRIMITIVES.tilt.identity).toEqual({ x: 0, y: 0, depth: 0 });
  });

  it("looks a primitive up by either property name", () => {
    expect(primitiveByWaapi("clipPath")).toBe(PRIMITIVES["clip-path"]);
    expect(primitiveByWaapi("strokeDashoffset")).toBe(
      PRIMITIVES["stroke-dashoffset"],
    );
    // First transform def in table order wins the ambiguous lookup.
    expect(primitiveByWaapi("transform")).toBe(PRIMITIVES.translate);
    expect(primitiveByWaapi("nope")).toBeUndefined();
    expect(primitiveByCss("clip-path")).toBe(PRIMITIVES["clip-path"]);
    expect(primitiveByCss("transform")).toBeUndefined();
    expect(primitiveByCss("opacity")).toBe(PRIMITIVES.opacity);
  });
});

describe("render", () => {
  it("renders every value shape to its CSS text", () => {
    expect(PRIMITIVES.opacity.render(0.5)).toBe(0.5);
    expect(PRIMITIVES.translate.render({ x: 0, y: 24 })).toBe(
      "translate(0px, 24px)",
    );
    expect(PRIMITIVES.translate.render({ x: "10%" })).toBe(
      "translate(10%, 0px)",
    );
    expect(PRIMITIVES.scale.render(0.9)).toBe("scale(0.9)");
    expect(PRIMITIVES.scale.render({ x: 0.9, y: 1 })).toBe("scale(0.9, 1)");
    expect(PRIMITIVES.rotate.render(45)).toBe("rotate(45deg)");
    expect(PRIMITIVES.rotate.render("0.5turn")).toBe("rotate(0.5turn)");
    expect(PRIMITIVES.filter.render({ blur: 8, brightness: 0.5 })).toBe(
      "blur(8px) brightness(0.5)",
    );
    expect(PRIMITIVES.filter.render({})).toBe("blur(0px) brightness(1)");
    expect(PRIMITIVES["clip-path"].render("inset(0 0 100% 0)")).toBe(
      "inset(0 0 100% 0)",
    );
    expect(PRIMITIVES["stroke-dashoffset"].render(320)).toBe(320);
    expect(PRIMITIVES["stroke-dashoffset"].render("length")).toBe("length");
    expect(PRIMITIVES.tilt.render({ y: -45, depth: -140 })).toBe(
      "perspective(1000px) translate3d(0px, 0px, -140px) rotateX(0deg) rotateY(-45deg)",
    );
  });

  it("exposes the from-value's variable values, parallel to vars", () => {
    expect(PRIMITIVES.opacity.vars).toEqual([]);
    expect(PRIMITIVES.opacity.varValues(1)).toEqual([]);
    expect(PRIMITIVES.translate.vars).toEqual(["--an-x", "--an-y"]);
    expect(PRIMITIVES.translate.varValues({ x: 0, y: 24 })).toEqual([
      "0px",
      "24px",
    ]);
    expect(PRIMITIVES.scale.varValues(0.9)).toEqual(["0.9"]);
    expect(PRIMITIVES.scale.varValues({ x: 0.9, y: 1 })).toEqual(["0.9 1"]);
    expect(PRIMITIVES.rotate.varValues(45)).toEqual(["45deg"]);
    expect(PRIMITIVES.rotate.varValues("0.5turn")).toEqual(["0.5turn"]);
    expect(PRIMITIVES.filter.varValues({ blur: 8 })).toEqual(["8px"]);
    expect(PRIMITIVES["clip-path"].varValues("inset(0 0 100% 0)")).toEqual([
      "inset(0 0 100% 0)",
    ]);
    expect(PRIMITIVES["stroke-dashoffset"].varValues(320)).toEqual(["320"]);
  });

  it("rewrites a literal fragment to read from its variable(s)", () => {
    expect(PRIMITIVES.opacity.varRef("0.5")).toBe("0.5");
    expect(
      PRIMITIVES.translate.varRef("translate(0px, 24px)"),
    ).toBe("translate(var(--an-x, 0px), var(--an-y, 24px))");
    expect(PRIMITIVES.scale.varRef("scale(0.9)")).toBe(
      "scale(var(--an-scale, 0.9))",
    );
    expect(PRIMITIVES.rotate.varRef("rotate(45deg)")).toBe(
      "rotate(var(--an-rotate, 45deg))",
    );
    expect(
      PRIMITIVES.filter.varRef("blur(8px) brightness(0.5)"),
    ).toBe("blur(var(--an-blur, 8px)) brightness(0.5)");
    expect(PRIMITIVES["clip-path"].varRef("inset(0 0 100% 0)")).toBe(
      "var(--an-clip, inset(0 0 100% 0))",
    );
    expect(PRIMITIVES["stroke-dashoffset"].varRef("320")).toBe(
      "var(--an-dash, 320)",
    );
  });
});

describe("compiler integration", () => {
  it("merges transform primitives in the locked order whatever the config order", () => {
    const cfg: AnimationConfig = {
      effects: [
        { name: "scale", from: 2, to: 1 },
        { name: "rotate", from: 0, to: 45 },
        { name: "translate", from: { x: 10, y: 20 }, to: { x: 0, y: 0 } },
      ],
    };
    const c = compile(cfg);
    expect(c.keyframes[0].transform).toBe(
      "translate(10px, 20px) rotate(0deg) scale(2)",
    );
    expect(c.keyframes[1].transform).toBe(
      "translate(0px, 0px) rotate(45deg) scale(1)",
    );
  });

  it("references variables only at the from stop, for every primitive", () => {
    const cfg: AnimationConfig = {
      effects: [
        { name: "translate", from: { x: 0, y: 24 }, to: { x: 0, y: 0 } },
        { name: "scale", from: 0.9, to: 1 },
        { name: "rotate", from: 0, to: 45 },
        { name: "filter", from: { blur: 8 }, to: { blur: 0 } },
        { name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" },
      ],
    };
    const c = compile(cfg);
    const fromStop = c.cssText.slice(0, c.cssText.indexOf("100%{"));
    for (const v of [
      "var(--an-x, 0px)",
      "var(--an-y, 24px)",
      "var(--an-scale, 0.9)",
      "var(--an-rotate, 0deg)",
      "var(--an-blur, 8px)",
      "var(--an-clip, inset(0 0 100% 0))",
    ]) {
      expect(fromStop).toContain(v);
    }
    expect(c.cssText.slice(c.cssText.indexOf("100%{"))).not.toContain("var(");
  });

  it("keeps WAAPI camelCase in keyframes and CSS names in cssText", () => {
    const cfg: AnimationConfig = {
      effects: [
        { name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" },
        { name: "stroke-dashoffset", from: 320, to: 0 },
      ],
    };
    const c = compile(cfg);
    expect(c.keyframes[0].clipPath).toBe("inset(0 0 100% 0)");
    expect(c.keyframes[0].strokeDashoffset).toBe(320);
    expect(c.cssText).toContain("clip-path:var(--an-clip, inset(0 0 100% 0))");
    expect(c.cssText).toContain("stroke-dashoffset:var(--an-dash, 320)");
    expect(c.cssText).not.toContain("clipPath");
    expect(c.cssText).not.toContain("strokeDashoffset");
  });

  it('passes "length" through for draw-in (measured at play time, step 5)', () => {
    const cfg: AnimationConfig = {
      effects: [{ name: "stroke-dashoffset", from: "length", to: 0 }],
    };
    const c = compile(cfg);
    expect(c.keyframes[0].strokeDashoffset).toBe("length");
    expect(c.cssText).toContain("stroke-dashoffset:var(--an-dash, length)");
  });

  it("writes value variables only for primitives the animation uses", () => {
    const multi = compile({
      effects: [
        { name: "translate", from: { x: 0, y: 24 }, to: { x: 0, y: 0 } },
        { name: "rotate", from: 0, to: 45 },
        { name: "scale", from: 0.9, to: 1 },
        { name: "filter", from: { blur: 8 }, to: { blur: 0 } },
        { name: "clip-path", from: "inset(0 0 100% 0)", to: "inset(0)" },
        { name: "stroke-dashoffset", from: 320, to: 0 },
      ],
    });
    for (const v of [
      "--an-x",
      "--an-y",
      "--an-scale",
      "--an-rotate",
      "--an-blur",
      "--an-clip",
      "--an-dash",
    ]) {
      expect(multi.variables[v]).toBeDefined();
    }
    expect(multi.variables["--an-x"]).toBe("0px");
    expect(multi.variables["--an-y"]).toBe("24px");
    expect(multi.variables["--an-scale"]).toBe("0.9");
    expect(multi.variables["--an-rotate"]).toBe("0deg");
    expect(multi.variables["--an-blur"]).toBe("8px");
    expect(multi.variables["--an-clip"]).toBe("inset(0 0 100% 0)");
    expect(multi.variables["--an-dash"]).toBe("320");

    const opacityOnly = compile({
      effects: [{ name: "opacity", from: 0, to: 1 }],
    });
    expect(Object.keys(opacityOnly.variables)).toEqual([
      "--an-duration",
      "--an-delay",
      "--an-easing",
      "--an-iterations",
    ]);
  });
});
