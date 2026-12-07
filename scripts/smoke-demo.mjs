// Smoke test for the built demo (demo spec §10.1 build checks).
//
// Loads the real _site/index.html + _site/demo.js in jsdom with a
// minimal Element.prototype.animate stub and asserts every act/scene
// is present and that real Animin motion is wired (animate() called).
// Run after `pnpm build:demo`; fails loudly on the first missing piece.
//
// This exists because vitest cannot catch bundling failures: the demo
// tests passed while the production bundle threw at load — the package
// declares "sideEffects": false, so esbuild tree-shook the bare
// side-effect import of the presets barrel and no preset was
// registered. The smoke test loads the bundle as the browser does, so
// a dropped import (or any other load-time throw) fails the gate here,
// not on the live demo.
//
// What jsdom cannot check: layout — horizontal overflow at 360 px and
// paint/smoothness are Samir's eye on the live demo (§10.3), not this.
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTDIR = join(ROOT, "_site");

// The size the badges must show: the measured core, gzipped — the
// same number `pnpm size` prints and build-demo injects (gzip -9 of
// dist/animin.min.js, spec §13). Derived from the built artifact, not
// a literal: a literal went stale the moment the core grew (#49), and
// the check exists to catch a stale badge, not to be one.
const BUNDLE = join(ROOT, "dist", "animin.min.js");
if (!existsSync(BUNDLE)) {
  console.error(`smoke-demo: FAIL: ${BUNDLE} is missing — run \`pnpm build\` first.`);
  process.exit(1);
}
const CORE_SIZE = String(
  execFileSync("gzip", ["-9", "-c", BUNDLE]).length,
);

// The version the eyebrow must show: the package version, so the
// hero can never claim a version the package does not have (#77).
const PKG_VERSION = JSON.parse(
  readFileSync(join(ROOT, "package.json"), "utf8"),
).version;

function fail(message) {
  console.error(`smoke-demo: FAIL: ${message}`);
  process.exit(1);
}

for (const file of ["index.html", "demo.js"]) {
  if (!existsSync(join(OUTDIR, file))) {
    fail(`${file} is missing — run \`pnpm build:demo\` first.`);
  }
}

const html = readFileSync(join(OUTDIR, "index.html"), "utf8");
const js = readFileSync(join(OUTDIR, "demo.js"), "utf8");

let animateCalls = 0;
const dom = new JSDOM(html, {
  url: "http://localhost:8000/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(window) {
    window.matchMedia = (q) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
    // In-view triggers fire at once for elements already in view.
    window.IntersectionObserver = class {
      constructor(cb) {
        this.cb = cb;
      }
      observe(el) {
        this.cb([{ target: el, isIntersecting: true }]);
      }
      unobserve() {}
      disconnect() {}
    };
    window.requestAnimationFrame = (cb) =>
      setTimeout(() => cb(Date.now()), 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    window.Element.prototype.animate = function () {
      animateCalls++;
      return {
        playState: "running",
        currentTime: 0,
        play() {},
        pause() {},
        cancel() {},
        reverse() {},
        finish() {},
        addEventListener() {},
        removeEventListener() {},
        onfinish: null,
        finished: Promise.resolve(),
      };
    };
    window.Element.prototype.getTotalLength = function () {
      return 100;
    };
  },
});
const { document } = dom.window;

const failures = [];
function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"} — ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures.push(name);
}

try {
  // The page's own <script src="./demo.js"> fails to load here (no
  // server); jsdom logs a resource error and continues. The eval below
  // is the bundle under test.
  dom.window.eval(js);
} catch (error) {
  check("demo.js evaluates without throwing", false, String(error?.message));
  process.exit(1);
}

// The headline words are separate spans split by a <br> — join them,
// because textContent has no space across the line break.
const heroWords = [...document.querySelectorAll("#hero-headline .word")]
  .map((w) => w.textContent)
  .join(" ");
check(
  "hero headline",
  heroWords === "Animin Mighty Tiny Animation Library",
  heroWords,
);
check(
  "hero eyebrow is the package version, below the title",
  document.querySelector("#hero-eyebrow")?.textContent?.trim() ===
    `V${PKG_VERSION}`,
  document.querySelector("#hero-eyebrow")?.textContent?.trim(),
);
check(
  "gallery has 21 cards",
  document.querySelectorAll(".gallery-card").length === 21,
  `got ${document.querySelectorAll(".gallery-card").length}`,
);
check(
  "gallery card configs present",
  document.querySelectorAll(".card-config").length === 21,
);
check(
  "size badges show the real number",
  [...document.querySelectorAll(".size-badge")].every((b) =>
    b.textContent.includes(CORE_SIZE),
  ),
  [...document.querySelectorAll(".size-badge")]
    .map((b) => b.textContent.trim())
    .join(" | "),
);
check("no unreplaced placeholders", !/\{\{ANIMIN/.test(html));
check("no root-absolute asset refs", !/(src|href)="\//.test(html));
check(
  "deck present, indicator 1 / 3",
  document.querySelector("#deck-indicator")?.textContent?.trim() === "1 / 3",
);
check("CM svg present", !!document.querySelector("#cm"));
check(
  "CM has 6 captions",
  document.querySelectorAll('[id^="cm-cap-"]').length === 6,
  `got ${document.querySelectorAll('[id^="cm-cap-"]').length}`,
);
check(
  "story has 3 chapters",
  document.querySelectorAll("#story figure").length === 3,
);
check(
  "story chapter 2 image is id/1029",
  /1029/.test(document.querySelectorAll("#story figure img")[1]?.src || ""),
);
check(
  "player has 5 chapter markers",
  document.querySelectorAll("#player-chapters button").length === 5,
  `got ${document.querySelectorAll("#player-chapters button").length}`,
);
check(
  "player readout 0:00 / 1:00",
  /0:00\s*\/\s*1:00/.test(document.querySelector("#player-time")?.textContent || ""),
  document.querySelector("#player-time")?.textContent || "",
);
check(
  "playground editor prefilled",
  /fade-up/.test(document.querySelector("#pg-editor")?.value || ""),
);
check(
  "proof comparison table present",
  !!document.querySelector("table.comparison"),
);
check(
  "reduced-motion panel present",
  !!document.querySelector("#rm-normal") &&
    !!document.querySelector("#rm-reduced"),
);
check(
  "determinism squares present",
  !!document.querySelector("#det-a") && !!document.querySelector("#det-b"),
);
check(
  "animate() was called (real motion wired)",
  animateCalls > 0,
  `${animateCalls} calls`,
);

// Interactions. The panel Play (#91) replays all 21 tiles with a
// 40 ms cascade — the first tile fires synchronously on the click
// (its timer is 0 ms), so animateCalls must rise right away.
const before = animateCalls;
document.querySelector("[data-panel-play]")?.click();
check(
  "panel Play triggers motion",
  animateCalls > before,
  `${before} -> ${animateCalls}`,
);
document.querySelector("#deck-next")?.click();
check(
  "deck Next advances",
  document.querySelector("#deck-indicator")?.textContent?.trim() === "2 / 3",
);
document.querySelector("#pg-run")?.click();
check(
  "playground Run: no error shown",
  (document.querySelector("#pg-error")?.textContent || "").trim() === "",
);
document.querySelector("#ui-toast-trigger")?.click();
check(
  "toast shows on click",
  !(document.querySelector("#ui-toast")?.hidden ?? true),
);
const toggle = document.querySelector("#ui-toggle");
toggle?.click();
check(
  "UI toggle flips aria-pressed",
  toggle?.getAttribute("aria-pressed") === "true",
);

console.log(`\nanimate() calls total: ${animateCalls}`);
if (failures.length > 0) {
  console.error(`smoke-demo: FAIL: ${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("PASS: built demo serves every act with real Animin motion.");
