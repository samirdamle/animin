// #165: every documented effect-string example must parse. README
// ships in the npm package, so a stale example freezes on the npm
// page. Extract data-animin="..." / parseEffect("...") /
// animin(el, "...") from README + docs + demo and run each through
// parseEffect. Placeholders and the "custom" escape hatch excluded.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEffect } from "../src/index";
import "../src/presets/index";

const FILES = [
  "README.md",
  "demo/index.html",
  "docs/prd/spec.md",
  "docs/release-notes/v0.1.0.md",
  "docs/presets.md",
];
const PATTERNS = [
  /data-animin="([^"]+)"/g,
  /parseEffect\("([^"]+)"\)/g,
  /animin\(el, "([^"]+)"\)/g,
];
const skip = (s: string) =>
  s === "custom" || s.includes("...") || s.includes("<") || s.includes(">");

describe("documented examples parse (#165)", () => {
  for (const file of FILES) {
    it(`${file}: all effect-string examples parse`, () => {
      const text = readFileSync(join(process.cwd(), file), "utf8");
      const examples = PATTERNS.flatMap((p) =>
        [...text.matchAll(p)].map((m) => m[1]),
      ).filter((s) => !skip(s));
      if (file === "README.md") expect(examples.length).toBeGreaterThan(0);
      for (const ex of examples) {
        expect(() => parseEffect(ex), `${file}: ${ex}`).not.toThrow();
      }
    });
  }
  it("no stale mode spelling in displayed demo snippet", () => {
    const html = readFileSync(join(process.cwd(), "demo/index.html"), "utf8");
    expect(html).not.toContain('"mode": "out"');
    expect(html).not.toContain('"mode": "in"');
  });
});
