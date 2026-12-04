// Build the library with esbuild (spec §13, §15).
//
// Produces:
//   dist/animin.min.js — src/index.ts bundled + minified, ESM, fully
//     self-contained. This is the artifact the size harness measures
//     (spec §13: gzip -9, budget 15,360 bytes). It carries the preset
//     *registry* but NOT the catalogue data (§13) — the data lives in
//     the presets entry below, so it never appears in the metafile.
//   dist/meta.json — the esbuild metafile from the minified build,
//     which scripts/size.mjs reads for the per-module breakdown.
//   dist/animin.js — src/index.ts bundled, unminified, ESM. This is
//     the "." export target (spec §15 exports map). Built together
//     with the presets entries, code-split, so all of them share one
//     registry chunk — a second copy of the registry would mean
//     presets register into a different map than `animin()` reads.
//   dist/presets.js — src/presets/index.ts, unminified, ESM, code-split.
//     The "./presets" export target. It re-exports the per-preset
//     entries below (and the registry helpers from the core), so a
//     bundler importing one preset follows only that preset's module.
//   dist/presets/<name>.js — one entry per preset (src/presets/<name>.ts),
//     unminified, ESM. This is what makes the barrel tree-shakeable:
//     each preset module self-registers on import, so the definitions
//     cannot live in one concatenated file — a bundler importing
//     `{ fadeUp }` from the barrel would have to keep all 25
//     `registerPreset()` calls. With one module per preset, the
//     bundler drops the 24 it never imports. The probe in
//     scripts/probe-presets.mjs measures exactly that.
//   dist/chunk-*.js — shared chunks (registry, errors, preset metadata).
//
// Type declarations are NOT emitted here; `tsc -p tsconfig.json` (run
// by `pnpm build`) emits dist/*.d.ts with emitDeclarationOnly.
//
// Stale chunks: esbuild never deletes old outputs, and a changed
// registry produces a new chunk hash — so the split build starts by
// removing dist/chunk-*.js and dist/presets/*.js. (The .d.ts files are
// tsc's, not this script's, so they are left alone.)
import * as esbuild from "esbuild";
import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OUTDIR = "dist";

for (const f of await readdir(OUTDIR).catch(() => [])) {
  if (f.startsWith("chunk-") && f.endsWith(".js")) {
    await rm(join(OUTDIR, f));
  }
}
for (const f of await readdir(join(OUTDIR, "presets")).catch(() => [])) {
  if (f.endsWith(".js")) {
    await rm(join(OUTDIR, "presets", f));
  }
}

// One entry per preset, discovered from the source directory — the
// catalogue is the source of truth, never a list duplicated here.
const presetEntries = Object.fromEntries(
  (await readdir("src/presets"))
    .filter((f) => f.endsWith(".ts") && f !== "index.ts")
    .map((f) => [
      `presets/${f.slice(0, -".ts".length)}`,
      `src/presets/${f}`,
    ]),
);

const minified = await esbuild.build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: "dist/animin.min.js",
  metafile: true,
});

await writeFile("dist/meta.json", JSON.stringify(minified.metafile));

await esbuild.build({
  entryPoints: {
    animin: "src/index.ts",
    presets: "src/presets/index.ts",
    ...presetEntries,
  },
  bundle: true,
  splitting: true,
  minify: false,
  format: "esm",
  outdir: "dist",
});

console.log(
  "built dist/animin.min.js + dist/animin.js + dist/presets.js (+ one entry per preset, shared chunks)",
);
