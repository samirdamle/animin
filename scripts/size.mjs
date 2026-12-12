// Size harness (spec §13).
//
// Rules, locked by the spec — do not quietly change them here:
// - Budget: core <= 20,480 bytes (20 kB, extended by Samir 2026-12-12 for the mask primitive, #146) gzipped. "Core" is dist/animin.min.js,
//   measured with the spec's exact command: `gzip -9 -c dist/animin.min.js`.
// - Run via `pnpm size`, which rebuilds first (build:core), so the number
//   is always fresh. Exits non-zero over budget — this is the CI gate.
// - Per-module accounting: bytes each module contributes to the bundle,
//   from the esbuild metafile (dist/meta.json). No per-module hard cap in
//   v0.1 — but a PR that grows any single module by > 10% must carry a
//   size note in its description; the total is the gate.
// - Raising the budget is a spec change: it needs Samir's decision and an
//   update to docs/prd/spec.md §13, never a quiet edit to this file.
// - Published figures (README, spec, demo hero) are refreshed from
//   `pnpm size` after every update. A stale size figure is a bug.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const BUDGET_BYTES = 20480;
const BUNDLE = "dist/animin.min.js";
const META = "dist/meta.json";

if (!existsSync(BUNDLE) || !existsSync(META)) {
  console.error(
    `Missing ${BUNDLE} or ${META} — run \`pnpm build:core\` first.`,
  );
  process.exit(1);
}

// The spec's exact measurement: gzip -9 of the minified bundle.
const gzipped = execFileSync("gzip", ["-9", "-c", BUNDLE]);
const totalBytes = gzipped.length;
const minifiedBytes = readFileSync(BUNDLE).length;

const meta = JSON.parse(readFileSync(META, "utf8"));
const output = meta.outputs[BUNDLE];
const modules = Object.entries(output.inputs)
  .map(([path, info]) => ({ path, bytes: info.bytesInOutput }))
  .sort((a, b) => b.bytes - a.bytes);

console.log(`core: ${BUNDLE}`);
console.log(`  minified: ${minifiedBytes} bytes`);
console.log(
  `  gzipped (gzip -9): ${totalBytes} bytes  (budget: ${BUDGET_BYTES} bytes)`,
);
console.log(`  headroom: ${BUDGET_BYTES - totalBytes} bytes`);
console.log("per-module bytes in bundle:");
for (const { path, bytes } of modules) {
  const share = ((bytes / minifiedBytes) * 100).toFixed(1);
  console.log(`  ${String(bytes).padStart(6)}  ${share.padStart(5)}%  ${path}`);
}

if (totalBytes > BUDGET_BYTES) {
  console.error(
    `FAIL: core is ${totalBytes} bytes gzipped — ${totalBytes - BUDGET_BYTES} bytes over the ${BUDGET_BYTES}-byte budget (spec §13).`,
  );
  process.exit(1);
}
console.log(
  `PASS: core is ${totalBytes} bytes gzipped, within the ${BUDGET_BYTES}-byte budget.`,
);
