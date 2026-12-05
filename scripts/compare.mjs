// Honest comparison measurement (spec §13).
//
// Measures the gzipped core sizes of the libraries developers actually
// compare against, with the SAME method as Animin's own `pnpm size`:
// esbuild bundle + minify, then `gzip -9` — same day, same method, core
// entry only (no presets, no plugins, no framework bindings), taken
// from the published npm tarball. No invented competitor sizes — ever.
//
// - `pnpm compare`         — measure and write docs/comparison.json.
// - `pnpm compare:check`   — re-measure and fail if the committed
//                            docs/comparison.json is stale, or if the
//                            README / spec / demo tables do not carry
//                            the measured figures. (CI runs this.)
//
// Competitor set: the three libraries in the demo's comparison table
// (demo/index.html). Adding a fourth means adding a row to all three
// surfaces (README, spec §13, demo) — do that deliberately, not by
// accident.
//
// Versions are PINNED. A new release of a competitor does not change
// the table — the table records the version measured and the date, and
// a re-measurement is a deliberate act (bump the version here, re-run
// `pnpm compare`, refresh the tables).
//
// Method per package: `npm install <pkg>@<version>` into an isolated
// cache dir (no scripts run — --ignore-scripts), then esbuild the
// package's ESM core entry (`module` field, falling back to
// `exports["."].import`) with --bundle --minify --format=esm, then
// `gzip -9`. The entry file is recorded per row, so the bundle
// boundary is checkable: if a package has no separable core entry,
// that is stated in the table instead of a number (spec §13).
import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "comparison.json");
const CACHE = join(ROOT, "node_modules", ".cache", "animin-compare");
const BUNDLE = join(ROOT, "dist", "animin.min.js");
const MEASURED_ON = "2026-12-04";
const CHECK = process.argv.includes("--check");

// Library | npm package | pinned version | note on the bundle boundary.
// The note is part of the table: the entry file is the claim, and the
// note says what it does and does not include.
const COMPETITORS = [
  {
    library: "GSAP",
    pkg: "gsap",
    version: "3.15.1",
    note: "Core + CSSPlugin (the standard gsap bundle). Plugins such as ScrollTrigger are separate files and are not included.",
  },
  {
    library: "Motion",
    pkg: "motion",
    version: "15.0.1",
    note: "Main entry re-exports framer-motion/dom (the DOM engine, no React — verified: no react string in the bundle). The ./mini reduced build is not the core entry.",
  },
  {
    library: "Anime.js",
    pkg: "animejs",
    version: "5.0.0",
    note: "Main entry aggregates all built-in modules (timeline, draggable, scroll observer, text, svg, spring). v5 ships no smaller core entry.",
  },
];

function fail(message) {
  console.error(`compare: FAIL: ${message}`);
  process.exit(1);
}

function gzip9(file) {
  return execFileSync("gzip", ["-9", "-c", file]).length;
}

function install(pkg, version) {
  const dir = join(CACHE, `${pkg}@${version}`);
  const installed = join(dir, "node_modules", pkg, "package.json");
  if (existsSync(installed)) {
    const got = JSON.parse(readFileSync(installed, "utf8")).version;
    if (got === version) return join(dir, "node_modules", pkg);
  }
  mkdirSync(dir, { recursive: true });
  console.log(`compare: installing ${pkg}@${version} …`);
  execFileSync(
    "npm",
    [
      "install",
      `${pkg}@${version}`,
      "--prefix",
      dir,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-save",
    ],
    { stdio: "inherit" },
  );
  return join(dir, "node_modules", pkg);
}

function resolveEntry(pkgDir) {
  const pkgJson = JSON.parse(
    readFileSync(join(pkgDir, "package.json"), "utf8"),
  );
  const entry =
    pkgJson.module ??
    pkgJson.exports?.["."]?.import ??
    pkgJson.exports?.["."] ??
    pkgJson.main;
  if (typeof entry !== "string") {
    fail(`no resolvable ESM core entry in ${pkgDir}/package.json`);
  }
  return { file: entry, pkgJson };
}

function measurePackage({ library, pkg, version, note }) {
  const pkgDir = install(pkg, version);
  const { file: entry, pkgJson } = resolveEntry(pkgDir);
  if (pkgJson.version !== version) {
    fail(`${pkg}: installed ${pkgJson.version}, expected ${version}`);
  }
  // Write every bundle to the same 13-character filename before
  // gzipping: gzip embeds the input filename in its header, so a
  // different filename would shift the byte count by the length
  // difference. "bundle.min.js" is 13 characters — the same header
  // length as the canonical "animin.min.js" in `pnpm size` — so every
  // row is directly comparable to Animin's own figure.
  const bundleDir = join(tmpdir(), "animin-compare-bundle");
  mkdirSync(bundleDir, { recursive: true });
  const outFile = join(bundleDir, "bundle.min.js");
  try {
    esbuild.buildSync({
      entryPoints: [join(pkgDir, entry)],
      bundle: true,
      minify: true,
      format: "esm",
      outfile: outFile,
      logLevel: "silent",
    });
  } catch (error) {
    fail(`${pkg}: esbuild failed on ${entry} — ${error.message}`);
  }
  const minified = readFileSync(outFile).length;
  const gzipped = gzip9(outFile);
  return {
    library,
    package: pkg,
    version,
    file: entry,
    minified,
    gzipped,
    measuredOn: MEASURED_ON,
    method: "esbuild bundle + minify, gzip -9, core entry only, published npm tarball",
    note,
  };
}

function measureAnimin() {
  if (!existsSync(BUNDLE)) {
    fail(
      "dist/animin.min.js is missing — run `pnpm build` first " +
        "(`pnpm compare` does not build the library).",
    );
  }
  const minified = readFileSync(BUNDLE).length;
  return {
    library: "@samirdamle/animin",
    package: "@samirdamle/animin",
    version: JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
      .version,
    file: "dist/animin.min.js",
    minified,
    gzipped: gzip9(BUNDLE),
    measuredOn: MEASURED_ON,
    method: "esbuild bundle + minify, gzip -9, core entry only",
    note: "Core entry: everything `import { animin }` pulls in. Preset catalogue excluded (separate entry, tree-shaken — spec §13).",
  };
}

function measureAll() {
  const rows = [measureAnimin()];
  for (const competitor of COMPETITORS) {
    const row = measurePackage(competitor);
    console.log(
      `compare: ${row.library} ${row.version} — minified ${row.minified} B, gzipped ${row.gzipped} B (${row.file})`,
    );
    rows.push(row);
  }
  return {
    method:
      "Same day, same method (esbuild bundle + minify, gzip -9), core entry only, from the published npm tarball. Never from a dev build or a CDN bundle with extra wrappers. If a competitor has no separable core entry, that is stated in the table instead of a number (spec §13).",
    measuredOn: MEASURED_ON,
    rows,
  };
}

function checkTables(data) {
  const problems = [];
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  const spec = readFileSync(join(ROOT, "docs", "prd", "spec.md"), "utf8");
  const demoHtml = readFileSync(join(ROOT, "demo", "index.html"), "utf8");
  for (const row of data.rows) {
    for (const [label, text] of [
      ["README.md", readme],
      ["docs/prd/spec.md", spec],
    ]) {
      if (!text.includes(row.library)) {
        problems.push(`${label} does not mention ${row.library}`);
      }
      if (!text.includes(row.version)) {
        problems.push(`${label} does not carry ${row.library} version ${row.version}`);
      }
      if (!text.includes(String(row.minified))) {
        problems.push(`${label} does not carry ${row.library} minified ${row.minified}`);
      }
      if (!text.includes(String(row.gzipped))) {
        problems.push(`${label} does not carry ${row.library} gzipped ${row.gzipped}`);
      }
    }
  }
  if (!demoHtml.includes("{{COMPARISON_ROWS}}")) {
    problems.push(
      "demo/index.html does not carry the {{COMPARISON_ROWS}} placeholder — the demo table is not fed from docs/comparison.json",
    );
  }
  if (readme.includes("TBD-measured") || spec.includes("TBD-measured")) {
    problems.push("a comparison table still carries TBD-measured figures");
  }
  return problems;
}

const data = measureAll();

if (!CHECK) {
  writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`compare: wrote ${OUT}`);
  console.log("compare: now refresh the tables in README.md, docs/prd/spec.md §13, and the demo (build-demo renders {{COMPARISON_ROWS}} from this file).");
  process.exit(0);
}

// --check: the committed file must match a fresh measurement, and the
// tables must carry the figures. A stale figure is a bug (standing rule).
if (!existsSync(OUT)) {
  fail("docs/comparison.json is missing — run `pnpm compare` first.");
}
const committed = JSON.parse(readFileSync(OUT, "utf8"));
const diffs = [];
if (committed.measuredOn !== data.measuredOn) {
  diffs.push(`measuredOn: committed ${committed.measuredOn}, measured ${data.measuredOn}`);
}
for (const [index, row] of data.rows.entries()) {
  const old = committed.rows?.[index];
  if (!old) {
    diffs.push(`${row.library}: missing from committed docs/comparison.json`);
    continue;
  }
  for (const key of ["library", "version", "file", "minified", "gzipped"]) {
    if (old[key] !== row[key]) {
      diffs.push(`${row.library} ${key}: committed ${old[key]}, measured ${row[key]}`);
    }
  }
}
const tableProblems = checkTables(data);
if (diffs.length > 0) {
  fail(
    "docs/comparison.json is stale — re-run `pnpm compare` and refresh the tables:\n  " +
      diffs.join("\n  "),
  );
}
if (tableProblems.length > 0) {
  fail(
    "comparison tables do not carry the measured figures:\n  " +
      tableProblems.join("\n  "),
  );
}
console.log("compare: PASS: docs/comparison.json matches a fresh measurement, and the README, spec, and demo tables carry the figures.");
