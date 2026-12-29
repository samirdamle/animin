// #171: README's bare `import "@samirdamle/animin/presets"` is dropped
// by bundlers honouring "sideEffects": false, so no presets register.
// Registration must be explicit: registerAllPresets() from the presets
// entry, pinned here through a real esbuild consumer bundle (package
// symlinked into a scratch node_modules, imported by name — exactly
// how a consumer's bundler sees it), not just source behaviour.
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { PRESETS, registerAllPresets } from "../src/presets/index";
import { isRegisteredPreset } from "../src/registry";

const ROOT = process.cwd();

async function bundleConsumer(entry: string, name: string): Promise<string> {
  const tmp = mkdtempSync(join(tmpdir(), "animin-consumer-"));
  mkdirSync(join(tmp, "node_modules", "@samirdamle"), { recursive: true });
  symlinkSync(ROOT, join(tmp, "node_modules", "@samirdamle", "animin"), "dir");
  const entryFile = join(tmp, "entry.mjs");
  writeFileSync(entryFile, entry);
  const outfile = join(tmp, name);
  await esbuild.build({
    entryPoints: [entryFile],
    bundle: true,
    minify: true,
    format: "esm",
    outfile,
    logLevel: "silent",
  });
  return outfile;
}

describe("registerAllPresets (#171)", () => {
  beforeAll(() => {
    if (!existsSync(join(ROOT, "dist", "presets.js")))
      execSync("pnpm build", { stdio: "inherit" });
  }, 120_000);

  it("is idempotent and registers all 17", () => {
    registerAllPresets();
    expect(() => registerAllPresets()).not.toThrow();
    expect(PRESETS).toHaveLength(17);
    for (const def of PRESETS) expect(isRegisteredPreset(def.name)).toBe(true);
  });

  it("registers all 17 in a bundled consumer (README pattern)", async () => {
    const bundle = await bundleConsumer(
      `import { registerAllPresets, isRegisteredPreset } from "@samirdamle/animin/presets";
       registerAllPresets();
       registerAllPresets();
       export const registered = ["fade","zoom","blur","wipe","gradient-fade","page-turn","pulse","shake","bounce","wiggle","heartbeat","float","spin","marquee","ken-burns","draw-in","assemble"].map(isRegisteredPreset);`,
      "all.mjs",
    );
    const mod = (await import(pathToFileURL(bundle).href)) as { registered: boolean[] };
    expect(mod.registered).toEqual(Array(17).fill(true));
  }, 60_000);

  it("single-preset import still tree-shakes (size + isolation)", async () => {
    const bundle = await bundleConsumer(
      `import { fade, isRegisteredPreset } from "@samirdamle/animin/presets";
       export const fadeName = fade.name;
       export const zoomRegistered = isRegisteredPreset("zoom");`,
      "one.mjs",
    );
    const gz = execFileSync("gzip", ["-9", "-c", bundle]).length;
    const coreGz = execFileSync("gzip", ["-9", "-c", join(ROOT, "dist", "animin.min.js")]).length;
    expect(gz).toBeLessThan(coreGz + 1024);
    const mod = (await import(pathToFileURL(bundle).href)) as {
      fadeName: string;
      zoomRegistered: boolean;
    };
    expect(mod.fadeName).toBe("fade");
    expect(mod.zoomRegistered).toBe(false);
  }, 60_000);

  it("no doc example uses the bare presets import", () => {
    for (const file of ["README.md", "docs/presets.md", "docs/acceptance/explainer.html"]) {
      const text = execFileSync("cat", [join(ROOT, file)], { encoding: "utf8" });
      expect(text, file).not.toContain('import "@samirdamle/animin/presets";');
    }
  });
});
