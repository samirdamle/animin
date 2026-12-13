# Acceptance test record — spec §14.6

Run: `pnpm acceptance` (requires `pnpm build` first — the page's import
map points at `dist/`). Runner: `scripts/acceptance.mjs`. Explainer:
`docs/acceptance/explainer.html` — **"Photosynthesis in 60 seconds"**,
5 chapters, 22 leaf steps, 9 timed voiceover captions.

## How the explainer was generated

Per §14.6, the explainer was written by an agent that had **only read
the docs** — the README, the spec, `presets.json`, the generated JSON
Schema, and the demo. It is deliberately a different topic from the
demo's own "How Animin works" explainer, to prove the docs alone are
enough to produce a working 60-second piece: SVG diagram builds
(draw-in), image treatments (ken-burns), text reveals (directional fade /
zoom), timed to a voiceover (timed captions — the v0.1 voiceover
form).

Two things the docs alone did not make obvious, found while writing
it — both recorded here rather than silently worked around:

1. **Serial + `at` never overlaps.** The spec says a step with `at`
   starts at that offset "regardless of mode" (§5.1), but the
   implementation clamps a serial step's start to the previous step's
   end (`scheduleSteps`: `start = max(cursor, base + at)`). An
   explainer whose chapter image treatment runs *under* its text
   reveals cannot be one serial sequence — the explainer's top level
   is therefore `mode: "parallel"` with an explicit `at` on every
   step. The README's sequence section now states the clamping
   plainly, so the next agent does not have to discover it.
2. **Loop presets must be bounded.** `ken-burns` defaults to infinite
   iterations, so an unbounded step makes `totalDuration()` Infinity.
   Both ken-burns steps set `iterations: 1` explicitly — the same
   bounding the demo applies to `float`.

## Checks (13/13 pass, 2026-12-04)

| # | Check | Result | What was actually checked |
|---|-------|--------|---------------------------|
| 1 | Timeline JSON validates | PASS | `validate(timeline)` valid; 22 leaf steps |
| 2 | Every step config validates | PASS | Each of the 22 leaf configs validated on its own, so a bad nested step cannot hide behind a valid whole |
| 3 | Total duration is exactly 60,000 ms | PASS | `totalDuration()` = 60,000 ms — computed per Rule L, never declared |
| 4 | Every step target exists in the page | PASS | All 22 selectors match ≥ 1 element in the page's DOM |
| 5 | Voiceover captions cover the 60 s | PASS | 9 captions, first at 0 ms, last at 54,000 ms, max gap 10,000 ms, every one of the 5 chapters has ≥ 1 caption |
| 6 | Page script runs and exposes `__explainer` | PASS | The page's own inline script (imports rewritten, import map not executed — see limits) runs in jsdom and exposes the timeline + `play()` |
| 7 | Every step fires exactly once | PASS | 22 `animate()` calls, targets exactly the 22 timeline targets |
| 8 | Timeline finishes | PASS | All 22 animations `finish()`ed at once; `tl.finished` resolved (no 5 s timeout) |
| 9 | Restart rebuilds and replays | PASS | Restart click produced 22 new `animate()` calls, all running |
| 10 | No console errors or warnings | PASS | jsdom virtual console clean for the whole run |
| 11 | Reduced-motion run degrades every animation | PASS | With `prefers-reduced-motion` mocked on: all 22 calls opacity-only or empty keyframes, duration ≤ 200 ms |
| 12 | Reduced-motion run still completes | PASS | Same run: `tl.finished` resolved |
| 13 | No reliance on assemble-in-sequence | PASS | Timeline uses no `assemble` step; the takeaways use the explicit parallel directional fade stagger (gap 80) — the expansion `assembleOn` applies. `compile({preset: "assemble"}, preset)` still throws `ANIMIN_UNSUPPORTED` (see below) |

**No acceptance item failed.** The two failures seen during
development were runner bugs, not library bugs, and are recorded
here because the fixes taught something about the test environment:

- *Reduced-motion check first failed* because the runner mocked
  `window.matchMedia` — but the probe reads the **bare global**
  `matchMedia` (`compile.ts: prefersReducedMotion`), not
  `window.matchMedia`. The runner now sets `globalThis.matchMedia`.
  (In a real browser the two are the same object; the distinction
  only matters because the library runs in Node in this runner.)
- *Assemble check first failed* because the runner called
  `compile({preset: "assemble"})` with no resolver — core alone
  resolves no preset names, so it threw `ANIMIN_UNKNOWN_PRESET`
  for every preset. With the presets entry's `preset` resolver it
  throws `ANIMIN_UNSUPPORTED`, as expected.

## Known gap, stated honestly (not in scope for step 12)

`assemble` cannot be a `sequence()` step: `compile()` refuses it
(`ANIMIN_UNSUPPORTED` — a composition, not a single animation) and
only `animin()` expands it. The explainer works around it with the
explicit parallel directional fade stagger, exactly as the demo does. The
ruling is Samir's (flagged in PR #41); this record does not amend
the spec or change core behaviour.

## Honest limits of this test

- **`getTotalLength()` is stubbed to 100** for draw-in: jsdom 29
  defines neither `SVGGeometryElement` nor `SVGPathElement`, so the
  runner assigns the stub per element (as the library's own SVG
  tests do). Draw-in lengths are not measured here — a real browser
  measures them at play time.
- **No layout or paint.** Whether the diagram reads, the captions
  sit well, or anything overflows at 360 px is not covered — the
  visual check is Samir's eye on the live page, same caveat as the
  demo smoke test.
- **The import map is not executed.** jsdom has no module /
  import-map execution, so the runner rewrites the page script's two
  import lines to bindings and evaluates the page's own script text
  in the jsdom window. The code that runs IS the page's code; the
  import map itself is verified only by reading it.
- **The library runs in Node, not in the jsdom window** (`dist/` is
  ESM and cannot be `window.eval`'d). The runner points the Node
  globals (`document`, `window`, `Element`, `matchMedia`) at the
  jsdom window for the duration of each run and restores them
  afterwards.
- **Captions are checked as data**, not by waiting 60 real seconds:
  the runner finishes every animation at once and asserts
  `tl.finished` resolves. The caption interval itself is the page's
  own code and runs during the test.

## Playing it in a browser

Serve the repo root (e.g. `python3 -m http.server` from the repo
root) after `pnpm build`, and open
`docs/acceptance/explainer.html`. Play / Pause / Restart are wired
to the timeline; the voiceover line updates as it plays.
