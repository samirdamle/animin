// Build the core bundle with esbuild (spec §13, §15).
//
// Produces:
//   dist/animin.min.js — bundled + minified, ESM. This is the artifact the
//     size harness measures (spec §13: gzip -9, budget 15,360 bytes).
//   dist/animin.js — bundled, unminified, ESM. This is the "." export
//     target (spec §15 exports map).
//   dist/meta.json — the esbuild metafile from the minified build, which
//     scripts/size.mjs reads for the per-module breakdown.
//
// Type declarations are NOT emitted here; `tsc -p tsconfig.json` (run by
// `pnpm build`) emits dist/*.d.ts with emitDeclarationOnly.
import * as esbuild from "esbuild";
import { writeFile } from "node:fs/promises";

const entry = "src/index.ts";

const minified = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: "dist/animin.min.js",
  metafile: true,
});

await writeFile("dist/meta.json", JSON.stringify(minified.metafile));

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  minify: false,
  format: "esm",
  outfile: "dist/animin.js",
});

console.log("built dist/animin.min.js + dist/animin.js");
