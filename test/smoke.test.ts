import { describe, expect, it } from "vitest";
import { VERSION } from "../src/index";

describe("scaffold smoke test", () => {
  it("exports a version", () => {
    expect(VERSION).toBe("0.1.0");
  });

  it("version is semver", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
