// Easing registry tests (spec §7, §9.3, §16.2): the locked built-in
// set, `smooth` as the signature default, raw passthrough, and the
// `registerEasing` registry — duplicates and bad names/values throw,
// registered names behave like built-ins in `resolveEasing`, the
// compiler, and `validate()`.
import { beforeEach, describe, expect, it } from "vitest";
import {
  AniminError,
  clearCompileCache,
  compile,
  registerEasing,
  resolveEasing,
  validate,
} from "../src/index";
import { DEFAULT_EASING } from "../src/easings";
import type { AnimationConfig } from "../src/index";

const SMOOTH = "cubic-bezier(0.22, 1, 0.36, 1)";

beforeEach(() => {
  clearCompileCache();
});

/** Run `fn`, expecting an `AniminError` naming `field`. */
function throwsNamed(fn: () => unknown, field: string): AniminError {
  let err: unknown;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(AniminError);
  const ae = err as AniminError;
  expect(ae.code).toBe("ANIMIN_INVALID_CONFIG");
  expect(ae.field).toBe(field);
  return ae;
}

const OPACITY: AnimationConfig = {
  effects: [{ name: "opacity", from: 0, to: 1 }],
};

describe("built-ins (spec §7)", () => {
  it("resolves every locked name to its exact CSS value", () => {
    expect([
      ["linear", "linear"],
      ["ease", "ease"],
      ["ease-in", "cubic-bezier(0.42, 0, 1, 1)"],
      ["ease-out", "cubic-bezier(0, 0, 0.58, 1)"],
      ["ease-in-out", "cubic-bezier(0.42, 0, 0.58, 1)"],
      ["smooth", "cubic-bezier(0.22, 1, 0.36, 1)"],
      ["overshoot", "cubic-bezier(0.34, 1.56, 0.64, 1)"],
    ]).toEqual([
      "linear",
      "ease",
      "ease-in",
      "ease-out",
      "ease-in-out",
      "smooth",
      "overshoot",
    ].map((n) => [n, resolveEasing(n)]));
  });

  it("defaults to smooth, the signature easing", () => {
    expect(DEFAULT_EASING).toBe("smooth");
    expect(resolveEasing("smooth")).toBe(SMOOTH);
    expect(compile(OPACITY).timing.easing).toBe(SMOOTH);
  });

  it("passes raw cubic-bezier() and steps() through unchanged", () => {
    expect(resolveEasing("cubic-bezier(0.2, 0, 0, 1)")).toBe(
      "cubic-bezier(0.2, 0, 0, 1)",
    );
    expect(resolveEasing("steps(4, jump-end)")).toBe("steps(4, jump-end)");
  });

  it("passes an unknown name through (the compiler trusts validate())", () => {
    expect(resolveEasing("not-a-real-easing")).toBe("not-a-real-easing");
  });

  it("does not resolve Object.prototype members as easings", () => {
    expect(resolveEasing("toString")).toBe("toString");
    expect(resolveEasing("constructor")).toBe("constructor");
  });
});

describe("registerEasing (spec §9.3)", () => {
  it("registers a custom easing that resolves, compiles, and validates", () => {
    registerEasing("my-ease", "cubic-bezier(0.2, 0, 0, 1)");
    expect(resolveEasing("my-ease")).toBe("cubic-bezier(0.2, 0, 0, 1)");
    expect(compile({ ...OPACITY, easing: "my-ease" }).timing.easing).toBe(
      "cubic-bezier(0.2, 0, 0, 1)",
    );
    expect(validate({ ...OPACITY, easing: "my-ease" }).valid).toBe(true);
  });

  it("rejects an unregistered name in validate(), before registration", () => {
    const r = validate({ ...OPACITY, easing: "not-yet-registered" });
    expect(r.valid).toBe(false);
    expect(r.errors[0].field).toBe("easing");
  });

  it("throws on a duplicate name — built-in or already registered", () => {
    const dup = throwsNamed(
      () => registerEasing("smooth", "linear"),
      "name",
    );
    expect(dup.fix).toContain("already taken");
    registerEasing("once-only", "linear");
    throwsNamed(() => registerEasing("once-only", "ease"), "name");
  });

  it("throws on a name that is not kebab-case", () => {
    for (const bad of ["MyEase", "1ease", "my ease", "", "my_ease", "-ease"]) {
      throwsNamed(() => registerEasing(bad, "linear"), "name");
    }
  });

  it("throws on a value that is not a CSS easing or an easing name", () => {
    for (const bad of ["garbage", "cubic-bezier(0.2)", "", "linear("]) {
      throwsNamed(() => registerEasing(`bad-value-${bad.length}`, bad), "value");
    }
  });

  it("accepts a keyword value and an alias to a built-in name", () => {
    registerEasing("flat", "linear");
    expect(resolveEasing("flat")).toBe("linear");
    registerEasing("soft", "smooth");
    expect(resolveEasing("soft")).toBe(SMOOTH);
  });

  it("resolves an alias to a registered name (stored resolved, never chained)", () => {
    registerEasing("gentle", "smooth");
    registerEasing("gentler", "gentle");
    expect(resolveEasing("gentler")).toBe(SMOOTH);
  });
});
