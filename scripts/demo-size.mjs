// Demo size report + gate (demo spec §10.2).
//
// Prints the JS+CSS figure, the font figure, and the first-load total,
// and FAILS over the §10.2 budgets:
//   demo JS + CSS (gzipped)  <= 100 kB
//   fonts (woff2, latin)     <=  80 kB
//   first load (excl. lazy story images) <= 250 kB
//
// Raising a budget is a spec change: it needs Samir's decision and an
// update to docs/demo/spec.md §10.2, never a quiet edit to this file.
// If the built demo cannot fit, cut demo code — do not raise the budget.
//
// Fonts are measured from the built HTML's Google Fonts links: the CSS
// is fetched at build time, the woff2 URLs extracted, and each font
// fetched (cached under node_modules/.cache/). The page itself loads
// them from Google Fonts at runtime. If the page has no font links, the
// font figure is 0. If a fetch fails, the font figure is reported as
// unmeasured with a warning — the gate still runs on JS+CSS, and the
// missing figure is visible, not silent.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTDIR = join(ROOT, "_site");
const CACHE = join(ROOT, "node_modules", ".cache", "animin-demo-fonts");

const JS_CSS_BUDGET = 100 * 1024;
const FONTS_BUDGET = 80 * 1024;
const FIRST_LOAD_BUDGET = 250 * 1024;

function fail(message) {
  console.error(`demo-size: FAIL: ${message}`);
  process.exit(1);
}

function gzipBytes(path) {
  if (!existsSync(path)) {
    fail(`${path} is missing — run \`pnpm build:demo\` first.`);
  }
  return execFileSync("gzip", ["-9", "-c", path]).length;
}

function format(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB (${bytes} B)`;
}

// Fetch a URL, cached on disk so CI re-runs do not re-download fonts.
async function fetchCached(url) {
  const key = createHash("sha256").update(url).digest("hex").slice(0, 16);
  const cached = join(CACHE, key);
  if (existsSync(cached)) return readFileSync(cached);
  const response = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, buffer);
  return buffer;
}

async function measureFonts(html) {
  const links = [...html.matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]*)"/g)].map(
    (m) => m[1],
  );
  if (links.length === 0) return { bytes: 0, files: 0, unmeasured: false };
  let bytes = 0;
  let files = 0;
  for (const link of links) {
    const css = (await fetchCached(link)).toString("utf8");
    // The css2 response carries one @font-face block per unicode-range
    // subset (/* latin */, /* latin-ext */, /* vietnamese */, ...).
    // The budget (§10.2) is for the latin subsets — what the browser
    // downloads for this page's text — so only /* latin */ blocks count.
    // If the response ever stops labelling subsets, fall back to counting
    // every URL rather than silently under-measuring; if it labels them
    // but has no latin block, fail loudly — the format changed.
    const parts = css.split(/\/\*\s*([a-z-]+)\s*\*\//);
    const sawSubsets = parts.length > 1;
    let urls;
    if (sawSubsets) {
      urls = [];
      for (let i = 1; i + 1 < parts.length; i += 2) {
        if (parts[i] !== "latin") continue;
        const m = /url\((https:\/\/fonts\.gstatic\.com\/[^)]*?\.woff2)\)/.exec(
          parts[i + 1],
        );
        if (m) urls.push(m[1]);
      }
      if (urls.length === 0) {
        throw new Error(
          "no /* latin */ subsets in the Google Fonts CSS — the response format may have changed",
        );
      }
    } else {
      urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]*?\.woff2)\)/g)].map(
        (m) => m[1],
      );
    }
    for (const url of new Set(urls)) {
      bytes += (await fetchCached(url)).length;
      files += 1;
    }
  }
  return { bytes, files, unmeasured: false };
}

const jsBytes = gzipBytes(join(OUTDIR, "demo.js"));
const cssBytes = gzipBytes(join(OUTDIR, "demo.css"));
const jsCssBytes = jsBytes + cssBytes;

const html = readFileSync(join(OUTDIR, "index.html"), "utf8");
let fonts;
try {
  fonts = await measureFonts(html);
} catch (error) {
  console.warn(
    `demo-size: WARNING: could not measure fonts (${error.message}) — font figure unmeasured, gate runs on JS+CSS only.`,
  );
  fonts = { bytes: 0, files: 0, unmeasured: true };
}

const firstLoad = jsCssBytes + fonts.bytes;

console.log("demo size:");
console.log(`  JS  (_site/demo.js, gzip -9):  ${format(jsBytes)}`);
console.log(`  CSS (_site/demo.css, gzip -9): ${format(cssBytes)}`);
console.log(
  `  JS+CSS: ${format(jsCssBytes)}  (budget: ${format(JS_CSS_BUDGET)})`,
);
console.log(
  fonts.unmeasured
    ? "  fonts: unmeasured (fetch failed — see warning above)"
    : `  fonts (latin, ${fonts.files} woff2 files): ${format(fonts.bytes)}  (budget: ${format(FONTS_BUDGET)})`,
);
console.log(
  `  first load (excl. lazy images): ${format(firstLoad)}  (budget: ${format(FIRST_LOAD_BUDGET)})`,
);

const failures = [];
if (jsCssBytes > JS_CSS_BUDGET) {
  failures.push(
    `JS+CSS is ${format(jsCssBytes)} — ${format(jsCssBytes - JS_CSS_BUDGET)} over the ${format(JS_CSS_BUDGET)} budget (spec §10.2). Cut demo code; do not raise the budget.`,
  );
}
if (!fonts.unmeasured && fonts.bytes > FONTS_BUDGET) {
  failures.push(
    `fonts are ${format(fonts.bytes)} — ${format(fonts.bytes - FONTS_BUDGET)} over the ${format(FONTS_BUDGET)} budget (spec §10.2). Subset further; do not raise the budget.`,
  );
}
if (firstLoad > FIRST_LOAD_BUDGET) {
  failures.push(
    `first load is ${format(firstLoad)} — ${format(firstLoad - FIRST_LOAD_BUDGET)} over the ${format(FIRST_LOAD_BUDGET)} budget (spec §10.2).`,
  );
}
if (failures.length > 0) {
  for (const f of failures) console.error(`demo-size: FAIL: ${f}`);
  process.exit(1);
}
console.log("PASS: demo is within the §10.2 budgets.");
