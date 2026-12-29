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
import { groupCardFor } from "./gallery.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "presets.json");
const DOCS_OUT = join(ROOT, "docs", "presets.md");
const CHECK = process.argv.includes("--check");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

const tmp = join(tmpdir(), `animin-presets-gen-${process.pid}`);
mkdirSync(tmp, { recursive: true });
const entryTs = join(tmp, "gen-entry.ts");
writeFileSync(
  entryTs,
  `export { PRESETS } from ${JSON.stringify(join(ROOT, "src", "presets", "index.ts"))};\nexport { PRESET_META, PRESET_NAMES } from ${JSON.stringify(join(ROOT, "src", "preset-meta.ts"))};\nexport { compile } from ${JSON.stringify(join(ROOT, "src", "compile.ts"))};\nexport { resolvePreset } from ${JSON.stringify(join(ROOT, "src", "registry.ts"))};\n`,
);
const entryJs = join(tmp, "gen-entry.mjs");
await esbuild.build({
  entryPoints: [entryTs],
  bundle: true,
  format: "esm",
  outfile: entryJs,
  logLevel: "silent",
});
const { PRESETS, PRESET_META, PRESET_NAMES, compile, resolvePreset } =
  await import(pathToFileURL(entryJs).href);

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

// Per-preset reference (spec §14.5, generated — never hand-written):
// for each preset, the config (as the demo gallery card shows and runs
// it), its CSS-variable form (the `--an-*` values the compiled
// animation reads, §4.2), the keyframe name, timing, and where to see
// it rendered (the demo gallery, Act 2). Compiled with the real
// compiler, so the doc can never disagree with what ships.
//
// `assemble` has no single keyframe set — it is a composition that
// `animin()` expands at play time to a parallel directional fade stagger over
// the container's children (§11), and `compile()` refuses it. The doc
// says so instead of inventing a keyframe form for it.
const DEMO_URL = "https://samirdamle.github.io/animin/";
const FAMILIES = ["enter", "exit", "emphasis", "loop", "svg"];

function presetDocSection(record) {
  const config = { preset: record.name, ...(record.defaults ?? {}) };
  const meta = PRESET_META[record.name];
  const natural = meta[0];
  const modeNote =
    natural === null
      ? "`mode` is rejected — this preset is direction-neutral (#120)."
      : `Natural direction: \`${natural}\` — \`{ preset: "${record.name}", mode: "${natural === "enter" ? "exit" : "enter"}" }\` inverts it at compile time (Rule M).`;
  let compiledBlock;
  try {
    const compiled = compile(config, resolvePreset);
    const variables = Object.entries(compiled.variables)
      .map(([key, value]) => `  ${key}: ${value};`)
      .join("\n");
    compiledBlock = [
      "Compiled keyframes (`" + compiled.name + "`, `" + compiled.timing.duration + " ms, easing `" + compiled.timing.easing + "`, repeat " + compiled.timing.iterations + "`):",
      "",
      "```json",
      JSON.stringify(compiled.keyframes, null, 2),
      "```",
      "",
      "CSS-variable form — write these on the element and the generated `@keyframes` rule reads them (§4.2, §10.3):",
      "",
      "```css",
      variables,
      "```",
    ].join("\n");
  } catch (error) {
    compiledBlock = [
      `No single keyframe set: \`compile()\` refuses this preset (\`${error.code ?? error.message}\`).`,
      "",
      "It is a composition, not one animation: `animin()` expands it at play time — for `assemble`, a parallel `directional fade` stagger (gap 80) over the container's element children (§11). It cannot be a `sequence()` step (flagged gap — see the README).",
    ].join("\n");
  }
  // Grouped presets (#68) are shown on another card: directional fade/left/
  // right on the Fade card (Direction selects them), wipe Exit on the
  // Wipe card (Mode Exit — the card's base is wipe at the default
  // bottom edge). The line names the card and the control that reaches
  // the preset, so the doc never points at a card that does not exist.
  const grouped = groupCardFor(record.name);
  const renderedLine = grouped
    ? `Rendered result: the demo gallery, Act 2 — [${DEMO_URL}#gallery-grid](${DEMO_URL}#gallery-grid), card \`data-preset="${grouped.card}"\` (${grouped.via}).`
    : `Rendered result: the demo gallery, Act 2 — [${DEMO_URL}#gallery-grid](${DEMO_URL}#gallery-grid), card \`data-preset="${record.name}"\`.`;
  return [
    `### \`${record.name}\``,
    "",
    record.description,
    "",
    modeNote,
    "",
    "Config (as the demo gallery card runs it):",
    "",
    "```json",
    JSON.stringify(config, null, 2),
    "```",
    "",
    compiledBlock,
    "",
    renderedLine,
    "",
  ].join("\n");
}

const docText = [
  "# Preset catalogue — reference",
  "",
  "> Generated by `scripts/presets.mjs` from the catalogue data — do not edit by hand (spec §14.2).",
  "> The rendered result for every preset is the demo gallery, Act 2 — the same config below is what each card runs.",
  "",
  "Every preset works in both directions via `mode: 'enter' | 'exit'` (§3.1 Rule M) — there are no mirrored preset names. Duration default follows the effective mode (enter 600 ms / exit 400 ms) unless the preset states its own default. Presets must be imported before use — the core alone resolves no preset names, including `assemble` (§15):",
  "",
  "```ts",
  'import { animin } from "@samirdamle/animin";',
  'import { registerAllPresets } from "@samirdamle/animin/presets";',
  'registerAllPresets();',
  "",
  'animin(".hero-title", { preset: "fade", direction: "top" });',
  "```",
  "",
  "## Smart defaults (effect-ID string, #156)",
  "",
  "Omitted options in an effect-ID string take these defaults. Shared: delay 0, origin `mc` (page-turn hinge follows `dir`), fill `both`, interrupt `cancel`, reduced-motion `auto`, repeat 1, swing false — unless the preset states its own below. Canonical IDs omit default-equal options.",
  "",
  "| Preset | Defaults |",
  "|---|---|",
  ...presets.map((r) => `| \`${r.name}\` | ${Object.entries(r.defaults ?? {}).map(([k, v]) => `\`${k}: ${JSON.stringify(v)}\``).join(", ") || "—"} |`),
  "",
  ...FAMILIES.flatMap((family) => [
    `## ${family[0].toUpperCase()}${family.slice(1)}`,
    "",
    ...presets
      .filter((record) => record.family === family)
      .flatMap((record) => presetDocSection(record).split("\n")),
  ]),
].join("\n");

if (CHECK) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    fail(
      "presets.json is stale — run `pnpm presets` to regenerate it (spec §14.2).",
    );
  }
  console.log("presets.json is up to date.");
  if (!existsSync(DOCS_OUT) || readFileSync(DOCS_OUT, "utf8") !== docText) {
    fail(
      "docs/presets.md is stale — run `pnpm presets` to regenerate it (spec §14.2, §14.5).",
    );
  }
  console.log("docs/presets.md is up to date.");
} else {
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT} (${presets.length} presets)`);
  writeFileSync(DOCS_OUT, docText);
  console.log(`wrote ${DOCS_OUT}`);
}
