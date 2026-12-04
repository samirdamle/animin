// Generate presets.json from the preset catalogue (spec §8.6, §14.2).
//
// Single source of truth: the TypeScript definitions in src/presets/
// generate the JSON; nothing is hand-written twice. The generation runs
// in `pnpm build` and CI fails if the checked-in file is stale
// (`pnpm presets:check`, like `pnpm schema:check`).
//
// Usage: node scripts/presets.mjs [--check]
//
// How it works: esbuild bundles a tiny entry re-exporting PRESETS (the
// catalogue, src/presets/index.ts) and PRESET_META (the validation
// table, src/preset-meta.ts) to a temp file, which is then imported —
// the script never parses TS itself and never reads dist/, so it works
// with or without a prior build. The output is deterministic: catalogue
// order, 2-space indent, trailing newline.
//
// The file the demo gallery reads (demo spec §7.2): the gallery
// renders from presets.json, so a corrupt or stale file fails the demo
// build loudly instead of rendering an empty gallery silently.
//
// Guards (all fail the build): a preset without family/description
// (catalogue data is mandatory, §14.5); the entry's names drifting
// from the validation table (one generates the other — they can never
// disagree); a non-JSON-able definition (a function in a definition
// would break the JSON spelling of the config schema).
import * as esbuild from "esbuild";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "presets.json");
const CHECK = process.argv.includes("--check");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

const tmp = join(tmpdir(), `animin-presets-gen-${process.pid}`);
mkdirSync(tmp, { recursive: true });
const entryTs = join(tmp, "gen-entry.ts");
writeFileSync(
  entryTs,
  `export { PRESETS } from ${JSON.stringify(join(ROOT, "src", "presets", "index.ts"))};\nexport { PRESET_META, PRESET_NAMES } from ${JSON.stringify(join(ROOT, "src", "preset-meta.ts"))};\n`,
);
const entryJs = join(tmp, "gen-entry.mjs");
await esbuild.build({
  entryPoints: [entryTs],
  bundle: true,
  format: "esm",
  outfile: entryJs,
  logLevel: "silent",
});
const { PRESETS, PRESET_META, PRESET_NAMES } = await import(
  pathToFileURL(entryJs).href
);

function fail(message) {
  console.error(`presets: FAIL: ${message}`);
  process.exit(1);
}

// The catalogue and the validation table can never drift: same names.
const entryNames = PRESETS.map((p) => p.name).sort();
const tableNames = [...PRESET_NAMES].sort();
if (JSON.stringify(entryNames) !== JSON.stringify(tableNames)) {
  fail(
    `preset names in src/presets/ (${entryNames.join(", ")}) do not match the validation table (${tableNames.join(", ")}).`,
  );
}

const presets = PRESETS.map((def) => {
  if (typeof def.family !== "string" || typeof def.description !== "string") {
    fail(
      `preset "${def.name}" is missing family/description — catalogue data is mandatory (§14.5).`,
    );
  }
  const meta = PRESET_META[def.name];
  if (meta === undefined) {
    fail(`preset "${def.name}" has no row in PRESET_META.`);
  }
  // JSON-ability: a definition is data — a function would break the
  // JSON spelling of the catalogue.
  try {
    JSON.stringify(def);
  } catch {
    fail(`preset "${def.name}" is not JSON-able.`);
  }
  return {
    name: def.name,
    family: def.family,
    description: def.description,
    natural: meta[0],
    defaults: def.defaults,
    effects: def.effects,
  };
});

const out = {
  version: pkg.version,
  generatedBy: "scripts/presets.mjs — do not edit by hand (spec §14.2)",
  presets,
};
const text = `${JSON.stringify(out, null, 2)}\n`;

if (CHECK) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    fail(
      "presets.json is stale — run `pnpm presets` to regenerate it (spec §14.2).",
    );
  }
  console.log("presets.json is up to date.");
} else {
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT} (${presets.length} presets)`);
}
