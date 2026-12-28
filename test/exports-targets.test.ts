// #168: every target in the package.json exports map must exist on
// disk after build. A declared subpath pointing at a file no build
// step generates (./style.css -> dist/animin.css) fails resolution
// for every consumer and freezes into the published version.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(
  readFileSync(join(process.cwd(), "package.json"), "utf8"),
) as { exports: Record<string, unknown> };

function targets(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object")
    return Object.values(value).flatMap(targets);
  return [];
}

describe("exports targets exist (#168)", () => {
  const entries = Object.entries(pkg.exports);
  it("exports map is non-empty", () => {
    expect(entries.length).toBeGreaterThan(0);
  });
  for (const [subpath, value] of entries) {
    it(`${subpath}: all targets exist after build`, () => {
      const list = targets(value);
      expect(list.length).toBeGreaterThan(0);
      for (const target of list) {
        expect(
          existsSync(join(process.cwd(), target)),
          `${subpath} -> ${target} missing (run pnpm build first)`,
        ).toBe(true);
      }
    });
  }
});
