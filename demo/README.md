# Demo

The Animin demo page — one page, six acts — built with Animin itself.
The demo spec is `docs/demo/spec.md`; the build order is D1–D8 in
`docs/demo/spec.md` §12.

## Run it

```sh
pnpm install
pnpm dev:demo   # watch + serve _site/ on http://localhost:8000
```

`pnpm dev:demo` serves the same files production serves, so dev and
prod cannot drift. `pnpm build:demo` builds once (it runs `pnpm build`
first — the demo imports the built `dist/` by package name, never
`../src/`).

## How the build works

`scripts/build-demo.mjs` (esbuild):

- `demo/src/main.ts` → `_site/demo.js` (bundled + minified, ESM).
- `demo/src/styles.css` (+ `tokens.css`, imported from it) → `_site/demo.css`.
- `demo/index.html` → `_site/index.html` with build-time replacements:
  `{{ANIMIN_SIZE}}` (measured core gzipped bytes, `gzip -9` of
  `dist/animin.min.js`), `{{ANIMIN_MIN}}` (minified core bytes),
  `{{ANIMIN_DATE}}` (build date), `{{ANIMIN_VERSION}}` (package
  version), `{{GALLERY}}` (cards generated from `presets.json` by
  `scripts/gallery.mjs`).

The gallery is fail-loud: a missing, empty, or unparseable
`presets.json`, or a rendered card count that does not match the record
count, fails the build. The size badge is injected, never typed by hand
— a stale figure is a bug.

`pnpm demo:size` prints the §10.2 budget report (demo JS+CSS ≤ 100 kB
gz, fonts ≤ 80 kB, first load ≤ 250 kB). Fonts are measured latin-only:
the Google Fonts stylesheet carries one file per unicode-range subset,
and only the latin files are what the browser downloads for this page.

`pnpm smoke:demo` loads the built `_site/` in jsdom and checks every
act is present and animating with real Animin motion. It exists because
vitest cannot catch bundling failures — the presets barrel was once
tree-shaken out of the production bundle while all tests passed, and
only the smoke test caught the load-time throw. It runs in CI after
`pnpm demo:size`.

## Where the configs live

All scene configs live as data in `demo/src/scenes/` — one module per
scene, each exporting its timeline JSON and its wiring function:

- `scenes/hero.ts` — Act 1 hero + Scene A website hero.
- `scenes/presentation.ts` — Scene B, the mini-deck.
- `scenes/explainer.ts` — Scene C, the Confusion Matrix.
- `scenes/story.ts` — Scene D, the story (attribute surface).
- `scenes/ui.ts` — Scene F, micro-interactions.
- `scenes/explainer60.ts` — Act 5, the 60-second timeline data.
- `player.ts` — Act 5, the timeline player.
- `gallery.ts` / `playground.ts` — Act 2 / Act 4 wiring.
- `chrome.ts` — header toggles, copy helper, motion override.
- `proof.ts` — Act 6 live panels.

The "View config" block on each scene shows the exact config the
wiring runs — no drift by construction.

## The no-keyframes rule

Demo CSS contains **zero** `@keyframes` rules: all motion on the page
comes from Animin. CI greps `demo/src/` and `_site/demo.css` for a
real at-rule definition and fails the build on a match. Do not write
the literal at-rule in a demo stylesheet — not even in a comment (that
broke PR #14 once, with the naive grep; the pattern is hardened now,
but the rule stands: demo CSS never defines keyframes).

## Reduced motion

The header toggle passes `reducedMotion: "instant"` to every demo
`animin()` / `sequence()` call it makes (via the shared `motionConfig()`
helper) and adds `data-motion="reduced"` to `<html>`; when off it passes
nothing (the library default `auto` honours the OS). The toggle affects
the *next* run of each animation, not a running one. Scenes rebuild
their timelines on replay so the toggle is re-read.
