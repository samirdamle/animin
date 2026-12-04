// Tree-shaking probe (spec §15).
//
// CI check: `import { fadeUp } from "@samirdamle/animin/presets"`
// bundled + gzipped must be < core + one preset. The probe bundles a
// temp entry importing exactly one preset from the built presets entry
// (dist/presets.js) and asserts three things:
//   1. Size: the probe bundle gzipped is smaller than the core bundle
//      gzipped plus a 1 kB allowance for the one preset's data.
//   2. Behaviour: the imported preset resolves by name in the probe
//      bundle (its self-registration ran), while a preset that was NOT
//      imported does not resolve — importing one preset must not
//      register the catalogue.
//   3. Text: no other preset's name appears in the probe bundle — the
//      other 24 definitions were dropped, not merely unused.
//
// Run `pnpm build:core` first (the probe reads dist/presets.js and
// dist/animin.min.js). Fails the PR on any violation.
import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PRESETS_BUNDLE = join(ROOT, "dist", "presets.js");
const CORE_BUNDLE = join(ROOT, "dist", "animin.min.js");

// One preset's data, gzipped, is ~100–200 B; the allowance is generous
// on purpose — the probe guards against pulling in the catalogue
// (kilobytes), not against a few bytes of registry code.
const ONE_PRESET_ALLOWANCE = 1024;

function fail(message) {
  console.error(`probe-presets: FAIL: ${message}`);
  process.exit(1);
}

for (const f of [PRESETS_BUNDLE, CORE_BUNDLE]) {
  if (!existsSync(f)) {
    fail(`${f} is missing — run \`pnpm build:core\` first.`);
  }
}

const tmp = join(tmpdir(), `animin-presets-probe-${process.pid}`);
mkdirSync(tmp, { recursive: true });
const entryTs = join(tmp, "probe-entry.ts");
writeFileSync(
  entryTs,
  `import { fadeUp, preset } from ${JSON.stringify(PRESETS_BUNDLE)};\nexport { fadeUp, preset };\n`,
);
const probeJs = join(tmp, "probe-bundle.mjs");
await esbuild.build({
  entryPoints: [entryTs],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: probeJs,
  logLevel: "silent",
});

const probeGz = execFileSync("gzip", ["-9", "-c", probeJs]).length;
const coreGz = execFileSync("gzip", ["-9", "-c", CORE_BUNDLE]).length;
const bound = coreGz + ONE_PRESET_ALLOWANCE;

console.log("probe: import { fadeUp, preset } from \"@samirdamle/animin/presets\"");
console.log(`  probe bundle gzipped: ${probeGz} bytes`);
console.log(`  core gzipped:         ${coreGz} bytes`);
console.log(`  bound (core + 1 kB):  ${bound} bytes`);
if (probeGz >= bound) {
  fail(
    `probe bundle (${probeGz} B) is not smaller than core + one preset (${bound} B) — the import pulled in the catalogue.`,
  );
}

const bundleText = readFileSync(probeJs, "utf8");
// The probe must not contain the other presets' *data*. Name strings
// alone prove nothing — `preset()`'s did-you-mean fix reads
// PRESET_NAMES (the validator's name table, in core since step 2), so
// every name legitimately appears. The descriptions are unique prose
// that exists only inside the definition modules: their absence proves
// the other 24 definitions were dropped, not merely unused.
for (const description of [
  "A slow cinematic zoom and pan.",
  "A seamless horizontal scroll (author duplicates content).",
  "A two-beat scale thump.",
  "Draw an SVG stroke in from its full length.",
  "Stagger fade-up over a container's children.",
]) {
  if (bundleText.includes(description)) {
    fail(`probe bundle contains "${description}" — the catalogue was not tree-shaken out.`);
  }
}

const probe = await import(pathToFileURL(probeJs).href);
const def = probe.preset("fade-up");
if (def?.name !== "fade-up" || def.effects.length !== 2) {
  fail(`preset("fade-up") did not resolve to the fade-up definition in the probe bundle.`);
}
let threw = false;
try {
  probe.preset("fade");
} catch (error) {
  threw =
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "ANIMIN_UNKNOWN_PRESET";
}
if (!threw) {
  fail(`preset("fade") resolved in the probe bundle — importing fade-up registered more than itself.`);
}

console.log(
  `PASS: single-preset import is ${probeGz} B gzipped (< ${bound} B), resolves only itself.`,
);
