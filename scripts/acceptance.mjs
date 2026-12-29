// Acceptance test runner (spec §14.6).
//
// Reads docs/acceptance/explainer.html, extracts the embedded timeline
// JSON, validates every config, and runs the page's own inline script
// in jsdom with a WAAPI stand-in (modelled on test/waapi.ts — jsdom
// has no Element.prototype.animate). Prints one PASS/FAIL line per
// check and exits non-zero on any failure.
//
// Usage: pnpm acceptance        (requires `pnpm build` first — the
//   import map points at dist/; the runner fails loudly if it is
//   missing, rather than testing stale output.)
//
// Honest limits (same class as the demo smoke test, §14.6):
// - getTotalLength() is stubbed to 100 for draw-in: jsdom does not
//   implement it, so draw-in lengths are not measured here.
// - No layout or paint: the visual check — does it LOOK right, does
//   the diagram read, does anything overflow — is Samir's eye on the
//   live page, not this runner.
// - The page's import map is not executed (jsdom has no module /
//   import-map execution): the runner rewrites the two import lines
//   to bindings and evaluates the page's own script text in the
//   jsdom window, so the code that runs IS the page's code.
// - Timed captions are checked as data (sorted, covering 60 s) and
//   the caption display is driven by the page's own interval; the
//   runner does not wait 60 real seconds — it finishes every
//   animation at once and asserts tl.finished resolves.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";
import { compile, sequence, totalDuration, validate } from "@samirdamle/animin";
import { preset } from "@samirdamle/animin/presets";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const htmlPath = join(root, "docs/acceptance/explainer.html");

const checks = [];
function check(name, pass, detail) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

// ---------------------------------------------------------------- WAAPI
// Minimal stand-in for Element.prototype.animate, modelled on
// test/waapi.ts. Records every call; finish() resolves, cancel()
// rejects with AbortError, matching the native contract the library
// relies on. It extends EventTarget and dispatches the `cancel` /
// `finish` events the library listens to — without those, makeAnim()
// throws on addEventListener.
class FakeAnimation extends EventTarget {
  constructor(keyframes, options) {
    super();
    this.keyframes = keyframes;
    this.options = options;
    this.playState = "running";
    this.currentTime = 0;
    this.playbackRate = 1;
    this.onfinish = null;
    this.oncancel = null;
    this.calls = [];
    this._resolve = null;
    this._reject = null;
    this.finished = new Promise((res, rej) => {
      this._resolve = res;
      this._reject = rej;
    });
    this.finished.catch(() => {});
  }
  play() {
    this.calls.push("play");
    if (this.playState === "idle" || this.playState === "finished") this.currentTime = 0;
    this.playState = "running";
  }
  pause() { this.calls.push("pause"); this.playState = "paused"; }
  reverse() { this.calls.push("reverse"); this.playState = "running"; }
  cancel() {
    this.calls.push("cancel");
    this.playState = "idle";
    this.currentTime = null;
    this._reject(new DOMException("The animation was cancelled.", "AbortError"));
    this.dispatchEvent(new Event("cancel"));
    this.oncancel?.();
  }
  finish() {
    this.calls.push("finish");
    this.playState = "finished";
    this._resolve(this);
    this.dispatchEvent(new Event("finish"));
    this.onfinish?.();
  }
}

function installWaapi(window) {
  const calls = [];
  window.Element.prototype.animate = function (keyframes, options) {
    const anim = new FakeAnimation(keyframes, options ?? {});
    anim.target = this;
    calls.push(anim);
    return anim;
  };
  // jsdom does not implement getTotalLength, which draw-in needs at
  // play time (§11) — and jsdom 29 defines neither SVGGeometryElement
  // nor SVGPathElement, so there is no prototype to stub. Assign the
  // stub per element, exactly as the library's own svg tests do
  // (test/svg.test.ts): the length is a known constant, not a
  // measurement.
  const tag = "getTotalLength";
  window.document
    .querySelectorAll("path, circle, rect, ellipse, line, polyline, polygon")
    .forEach((el) => {
      el[tag] = () => 100;
    });
  return calls;
}

// ------------------------------------------------------------ data walk
function walkSteps(steps, out) {
  for (const step of steps ?? []) {
    if (step.config && "steps" in step.config) {
      walkSteps(step.config.steps, out);
    } else {
      out.push(step);
    }
  }
  return out;
}

// ------------------------------------------------------------------ run
const dist = join(root, "dist/animin.js");
if (!existsSync(dist)) {
  console.error(`FAIL  dist missing — run \`pnpm build\` first (${dist} not found)`);
  process.exit(1);
}

const html = readFileSync(htmlPath, "utf8");
const jsonMatch = html.match(
  /<script type="application\/json" id="explainer-timeline">([\s\S]*?)<\/script>/,
);
if (!jsonMatch) {
  console.error("FAIL  no #explainer-timeline JSON found in docs/acceptance/explainer.html");
  process.exit(1);
}
const data = JSON.parse(jsonMatch[1]);
const timeline = data.timeline;
const leafSteps = walkSteps(timeline.steps, []);

// 1 — the whole timeline validates.
{
  const result = validate(timeline);
  check(
    "timeline JSON validates",
    result.valid,
    result.valid ? `${leafSteps.length} leaf steps` : result.errors.map((e) => `${e.field}: ${e.fix}`).join("; "),
  );
}

// 2 — every leaf step config validates on its own (so a bad nested
// step cannot hide behind a valid whole).
{
  const bad = [];
  for (const step of leafSteps) {
    const result = validate(step.config);
    if (!result.valid) bad.push(`${step.target ?? "?"}: ${result.errors.map((e) => e.field).join(", ")}`);
  }
  check("every step config validates", bad.length === 0, bad.length ? bad.join("; ") : `${leafSteps.length} steps`);
}

// 3 — total duration is exactly 60,000 ms, computed, never declared.
{
  const total = totalDuration(timeline);
  check("total duration is exactly 60,000 ms", total === 60000, `totalDuration() = ${total} ms`);
}

// 4 — every step target resolves to at least one element in the page.
{
  const dom = new JSDOM(html);
  const missing = leafSteps
    .map((s) => s.target)
    .filter((t) => typeof t === "string" && dom.window.document.querySelectorAll(t).length === 0);
  check(
    "every step target exists in the page",
    missing.length === 0,
    missing.length ? `missing: ${missing.join(", ")}` : `${leafSteps.length} targets resolve`,
  );
  dom.window.close();
}

// 5 — voiceover captions: sorted, covering the full 60 s, one per
// chapter (the v0.1 voiceover form).
{
  const caps = data.captions;
  const sorted = caps.every((c, i) => i === 0 || c.at >= caps[i - 1].at);
  const gaps = caps.slice(1).map((c, i) => c.at - caps[i].at);
  const maxGap = Math.max(...gaps);
  const firstOk = caps[0]?.at <= 1000;
  const lastOk = caps[caps.length - 1]?.at >= 54000;
  const chapterCovered = data.chapters.every((ch, i) => {
    const end = data.chapters[i + 1]?.at ?? 60000;
    return caps.some((c) => c.at >= ch.at && c.at < end);
  });
  const pass = sorted && firstOk && lastOk && maxGap <= 12000 && chapterCovered;
  check(
    "voiceover captions cover the 60 s",
    pass,
    `${caps.length} captions, first at ${caps[0]?.at} ms, last at ${caps[caps.length - 1]?.at} ms, max gap ${maxGap} ms, all ${data.chapters.length} chapters covered: ${chapterCovered}`,
  );
}

// 6 — the page's own script plays the timeline to completion: every
// step fires, no console errors or warnings, tl.finished resolves.
{
  const messages = [];
  const virtualConsole = new VirtualConsole();
  for (const type of ["jsdomError", "error", "warn"]) {
    virtualConsole.on(type, (msg) => messages.push(`${type}: ${msg}`));
  }
  const dom = new JSDOM(html, {
    url: "https://example.invalid/docs/acceptance/explainer.html",
    virtualConsole,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const calls = installWaapi(window);
  // The library is imported in Node, so its `document` / `window` /
  // `Element` lookups resolve against the Node globals — point those
  // at this jsdom window for the duration of the run, and restore
  // them afterwards so the two runs (normal, reduced-motion) cannot
  // contaminate each other. (The demo smoke test avoids this by
  // running the bundle inside jsdom; this runner cannot, because
  // dist/animin.js is ESM and cannot be window.eval'd.)
  const savedGlobals = {};
  for (const key of ["document", "window", "Element", "HTMLElement", "SVGElement", "requestAnimationFrame"]) {
    savedGlobals[key] = globalThis[key];
  }
  globalThis.document = window.document;
  globalThis.window = window;
  globalThis.Element = window.Element;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.SVGElement = window.SVGElement;
  globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  // jsdom has no matchMedia; the library guards it, so a normal run
  // is full motion. (The reduced-motion run is check 7, separate
  // window, mocked matchMedia.)
  window.__sequence = sequence;
  window.__totalDuration = totalDuration;
  const scriptMatch = html.match(/<script type="module" id="explainer-script">([\s\S]*?)<\/script>/);
  const script = scriptMatch[1]
    .replace(/import \{[^}]*\} from "@samirdamle\/animin";/, "const sequence = window.__sequence; const totalDuration = window.__totalDuration;")
    .replace(/import \{ registerAllPresets \} from "@samirdamle\/animin\/presets";\s*registerAllPresets\(\);/, "");
  window.eval(script);
  const explainer = window.__explainer;
  if (!explainer) {
    check("page script runs and exposes __explainer", false, "window.__explainer missing after eval");
  } else {
    check("page script runs and exposes __explainer", true, "timeline + play() exposed");
    explainer.play();
    const expectedTargets = leafSteps.map((s) => s.target).sort();
    const actualTargets = calls.map((a) => `#${a.target.id}`).sort();
    const targetsMatch =
      expectedTargets.length === actualTargets.length &&
      expectedTargets.every((t, i) => t === actualTargets[i]);
    check(
      "every step fires exactly once",
      targetsMatch,
      `${calls.length} animate() calls (expected ${expectedTargets.length})${targetsMatch ? "" : ` — expected ${expectedTargets.join(",")}, got ${actualTargets.join(",")}`}`,
    );
    // Finish everything at once and require tl.finished to resolve —
    // the timeline really completes, it does not just start.
    for (const anim of calls) anim.finish();
    const finished = await Promise.race([
      explainer.tl.finished.then(() => true),
      new Promise((res) => setTimeout(() => res(false), 5000)),
    ]);
    check("timeline finishes (tl.finished resolves)", finished, finished ? "resolved after finish()" : "timed out after 5 s");
    // Restart rebuilds a fresh timeline and plays again.
    const before = calls.length;
    window.document.getElementById("ph-restart").click();
    const replayed = calls.length > before && calls.slice(before).every((a) => a.playState === "running");
    check("restart rebuilds and replays", replayed, replayed ? `${calls.length - before} new animate() calls, all running` : `${calls.length - before} new calls`);
    for (const anim of calls.slice(before)) anim.finish();
  }
  check(
    "no console errors or warnings during the run",
    messages.length === 0,
    messages.length ? messages.join(" | ") : "clean",
  );
  for (const [key, value] of Object.entries(savedGlobals)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
  dom.window.close();
}

// 7 — reduced motion: with prefers-reduced-motion mocked on, the
// same timeline still completes, and every animation degrades —
// opacity-only keyframes, or no keyframes at all, duration ≤ 200 ms.
{
  const messages = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (msg) => messages.push(`jsdomError: ${msg}`));
  const dom = new JSDOM(html, {
    url: "https://example.invalid/docs/acceptance/explainer.html",
    virtualConsole,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  // Mock the OS preference on the jsdom window — and point the Node
  // globals at this window (see check 6) so the library's
  // matchMedia probe reads the mock.
  window.matchMedia = (query) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  const savedGlobals = {};
  for (const key of ["document", "window", "Element", "HTMLElement", "SVGElement", "requestAnimationFrame", "matchMedia"]) {
    savedGlobals[key] = globalThis[key];
  }
  globalThis.document = window.document;
  globalThis.window = window;
  globalThis.Element = window.Element;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.SVGElement = window.SVGElement;
  globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  // The preference probe reads the BARE global `matchMedia`
  // (compile.ts: prefersReducedMotion), not `window.matchMedia` —
  // setting it on the jsdom window alone does nothing. Point the
  // Node global at the mock.
  globalThis.matchMedia = window.matchMedia.bind(window);
  const calls = installWaapi(window);
  window.__sequence = sequence;
  window.__totalDuration = totalDuration;
  const scriptMatch = html.match(/<script type="module" id="explainer-script">([\s\S]*?)<\/script>/);
  const script = scriptMatch[1]
    .replace(/import \{[^}]*\} from "@samirdamle\/animin";/, "const sequence = window.__sequence; const totalDuration = window.__totalDuration;")
    .replace(/import \{ registerAllPresets \} from "@samirdamle\/animin\/presets";\s*registerAllPresets\(\);/, "");
  window.eval(script);
  const explainer = window.__explainer;
  explainer.play();
  const degraded = calls.every((anim) => {
    const kfs = Array.isArray(anim.keyframes) ? anim.keyframes : [];
    const opacityOnly = kfs.every((kf) => {
      const props = Object.keys(kf).filter((p) => p !== "offset" && p !== "easing" && p !== "composite");
      return props.length === 0 || (props.length === 1 && props[0] === "opacity");
    });
    const duration = typeof anim.options?.duration === "number" ? anim.options.duration : 0;
    return opacityOnly && duration <= 200;
  });
  check(
    "reduced-motion run degrades every animation",
    degraded,
    `${calls.length} animate() calls, all opacity-only or empty, duration ≤ 200 ms${degraded ? "" : " — see keyframes above"}`,
  );
  for (const anim of calls) anim.finish();
  const finished = await Promise.race([
    explainer.tl.finished.then(() => true),
    new Promise((res) => setTimeout(() => res(false), 5000)),
  ]);
  check("reduced-motion run still completes", finished, finished ? "resolved" : "timed out after 5 s");
  for (const [key, value] of Object.entries(savedGlobals)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
  dom.window.close();
}

// 8 — the assemble gap, stated honestly: assemble is NOT a sequence
// step (compile() refuses it). This check asserts the explainer does
// not use it, and documents that the takeaways use the explicit
// parallel directional fade stagger instead (the expansion assembleOn applies).
{
  const usesAssemble = leafSteps.some((s) => s.config?.preset === "assemble");
  let assembleRefused = false;
  try {
    // The resolver matters: core alone resolves no preset names, so
    // compile() without one throws ANIMIN_UNKNOWN_PRESET for every
    // preset. With the presets entry's resolver, assemble throws
    // ANIMIN_UNSUPPORTED — a composition, not a single animation.
    compile({ preset: "assemble" }, preset);
  } catch (err) {
    assembleRefused = err?.code === "ANIMIN_UNSUPPORTED";
  }
  check(
    "explainer does not rely on assemble-in-sequence (known gap)",
    !usesAssemble && assembleRefused,
    usesAssemble
      ? "timeline uses assemble as a step — would throw at play time"
      : "takeaways use the explicit parallel directional fade stagger (gap 80); compile() still refuses assemble as a step, as documented in docs/acceptance-test.md",
  );
}

const failed = checks.filter((c) => !c.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed.`);
if (failed.length) {
  console.log(`FAILED: ${failed.map((c) => c.name).join("; ")}`);
  process.exit(1);
}
