// Build the demo page (demo spec §7.2, §7.3; phase P1, step D1).
//
// Produces:
//   _site/demo.js     — demo/src/main.ts, bundled + minified, ESM.
//   _site/demo.css    — demo/src/styles.css (+ tokens.css), minified.
//   _site/index.html  — demo/index.html with build-time replacements:
//     {{ANIMIN_SIZE}}    -> measured core gzipped bytes (§7.3, library §13
//                           measurement verbatim: `gzip -9 -c
//                           dist/animin.min.js`).
//     {{ANIMIN_VERSION}} -> package version from package.json.
//     {{GALLERY}}        -> gallery markup (empty at D1; see below).
//
// The demo consumes the library exactly as a user would: demo/src/*.ts
// imports `@samirdamle/animin` by name, resolved through the package's
// own exports map (self-reference). A demo that imports `../src/`
// directly is forbidden — it would hide packaging bugs from the very
// page meant to prove the package works. `pnpm build` (library ->
// dist/) must run before this script; `pnpm build:demo` does that.
//
// Gallery / presets.json (§7.2): the gallery is generated from
// `presets.json`, which the library build generates (library §14.2,
// step 9 — not landed yet). At D1 there is no presets.json and the
// gallery renders nothing. So the rule here is: if presets.json exists
// it must parse (a corrupt file fails the build); if it is missing, the
// build warns loudly and renders an empty gallery. The fail-loud rule
// ("missing presets.json fails the build") activates in D3, when gallery
// generation lands — failing now would make D1 unbuildable, since the
// file cannot exist until library step 9.
//
// Usage:
//   pnpm build:demo   — one-shot build (runs `pnpm build` first).
//   pnpm dev:demo     — watch + serve _site/ on http://localhost:8000.
//                       Dev serves the same files as production, so dev
//                       and prod cannot drift.
import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { watch } from "node:fs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTDIR = join(ROOT, "_site");
const PORT = Number(process.env.PORT ?? 8000);
const WATCH = process.argv.includes("--watch");

const BUNDLE = join(ROOT, "dist", "animin.min.js");

function fail(message) {
  console.error(`build-demo: FAIL: ${message}`);
  process.exit(1);
}

// The spec's exact measurement, verbatim (library §13): gzip -9 of the
// minified core bundle. The same number `pnpm size` prints.
function measureCoreSize() {
  if (!existsSync(BUNDLE)) {
    fail(
      "dist/animin.min.js is missing — run `pnpm build` first " +
        "(`pnpm build:demo` does this for you).",
    );
  }
  return execFileSync("gzip", ["-9", "-c", BUNDLE]).length;
}

// Gallery source (§7.2). Returns the gallery HTML for the {{GALLERY}}
// placeholder: empty at D1, rendered from presets.json at D3.
function galleryHtml() {
  const candidates = [
    join(ROOT, "presets.json"),
    join(ROOT, "dist", "presets.json"),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    console.warn(
      "build-demo: WARNING: presets.json not found — gallery renders " +
        "empty (expected until D3; library step 9 generates presets.json).",
    );
    return "<!-- Gallery renders here from D3 (presets.json not yet generated). -->";
  }
  let data;
  try {
    data = JSON.parse(readFileSync(found, "utf8"));
  } catch (error) {
    fail(`presets.json at ${found} does not parse as JSON: ${error.message}`);
  }
  const presets = Array.isArray(data) ? data : data.presets;
  if (!Array.isArray(presets) || presets.length === 0) {
    fail(`presets.json at ${found} has no presets array — refusing to render an empty gallery silently.`);
  }
  // D3 renders the cards from this data. At D1 the data exists but the
  // renderer does not, so the gallery stays empty rather than half-built.
  console.warn(
    `build-demo: WARNING: presets.json found (${presets.length} presets) but gallery rendering lands in D3 — gallery renders empty for now.`,
  );
  return "<!-- Gallery renders here from D3. -->";
}

function renderIndexHtml() {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const html = readFileSync(join(ROOT, "demo", "index.html"), "utf8")
    .replaceAll("{{ANIMIN_SIZE}}", String(measureCoreSize()))
    .replaceAll("{{ANIMIN_VERSION}}", pkg.version)
    .replaceAll("{{GALLERY}}", galleryHtml());
  const leftover = html.match(/\{\{[A-Z_]+\}\}/);
  if (leftover) {
    fail(`demo/index.html has an unreplaced placeholder: ${leftover[0]}`);
  }
  mkdirSync(OUTDIR, { recursive: true });
  writeFileSync(join(OUTDIR, "index.html"), html);
}

const jsOptions = {
  entryPoints: [join(ROOT, "demo", "src", "main.ts")],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: join(OUTDIR, "demo.js"),
};

const cssOptions = {
  entryPoints: [join(ROOT, "demo", "src", "styles.css")],
  bundle: true,
  minify: true,
  outfile: join(OUTDIR, "demo.css"),
};

async function buildAll() {
  mkdirSync(OUTDIR, { recursive: true });
  await esbuild.build(jsOptions);
  await esbuild.build(cssOptions);
  renderIndexHtml();
  console.log(
    `built _site/demo.js + _site/demo.css + _site/index.html (core ${measureCoreSize()} B gzipped)`,
  );
}

if (!WATCH) {
  await buildAll();
} else {
  const jsCtx = await esbuild.context(jsOptions);
  const cssCtx = await esbuild.context(cssOptions);
  await jsCtx.watch();
  await cssCtx.watch();
  renderIndexHtml();
  // esbuild watches build inputs only; demo/index.html is copied by this
  // script, so watch it separately and re-render on change.
  watch(join(ROOT, "demo", "index.html"), () => {
    try {
      renderIndexHtml();
      console.log("rebuilt _site/index.html");
    } catch (error) {
      console.error(`build-demo: index.html rebuild failed: ${error.message}`);
    }
  });
  // Serve _site/ with a static server (same files as production).
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = createServer(async (req, res) => {
    try {
      const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
      const file = join(OUTDIR, path);
      const data = await readFile(file);
      const ext = path.slice(path.lastIndexOf("."));
      res.writeHead(200, { "content-type": mime[ext] ?? "application/octet-stream" });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  server.listen(PORT, () => {
    console.log(`demo dev server: http://localhost:${PORT}/ (serving _site/)`);
  });
}
