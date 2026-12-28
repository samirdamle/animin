# Animin Demo — Technical Specification (v0.1)

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Owner:** Samir Damle
- **Author:** Neo (with Samir)
- **Repo:** `samirdamle/animin` (public, MIT)
- **Package:** `@samirdamle/animin`
- **Tracking:** Issue [#10](https://github.com/samirdamle/animin/issues/10) (demo spec)
- **Strategy:** [`docs/plans/demo-strategy.md`](https://github.com/samirdamle/animin/blob/develop/docs/plans/demo-strategy.md) (PR #9 merged into `develop` at `f96d3bd`)
- **Library spec:** [`docs/prd/spec.md`](https://github.com/samirdamle/animin/blob/develop/docs/prd/spec.md) (§16.1 is the demo page; §18 step 11 is the demo build step)

Conventions in this spec: **[Decided]** marks a settled decision (Samir, 2026-12-03, or locked here by the strategy). **[Proposal]** marks something this spec locks unless Samir objects — each carries a recommendation. Nothing is left as a bare open hole. Where a value is a number, it is the number: an engineer must be able to implement from this document without asking questions. Cross-references like "library §3.4" mean the library spec (`docs/prd/spec.md`); references without a qualifier mean this document.

## 2. Goals / non-goals

**Goals.** [Decided] One elegant page that *is* the evidence for the library: a great hero, a great slide build, a great explainer, and a great story — all built with Animin itself — so a visitor understands the library in 30 seconds and can copy a working config in under five minutes. The page informs (what can this do, exactly?) and inspires (what could *I* make with this?). Every act does at least one; the best do both.

**The hard rule — no faked motion.** [Decided] The demo never fakes motion: no hand-written `@keyframes` standing in for an Animin effect, anywhere. If a scene needs an effect the library does not have yet, the scene waits — a demo that cheats is worse than a demo that is late. The rule is enforced, not aspirational: `demo/src/styles.css` (and every demo stylesheet) contains zero `@keyframes` rules, and CI fails the build if one appears (§7.4). Plain CSS may only change non-motion properties (colour, background, border) on state change; all movement goes through the library.

**Non-goals (v0.1).** [Decided] No multi-page site (one page, six acts). No PR preview deployments (§8). No framework, no tracking, no hero video, no comments or analytics. No framework-binding demos (library §17 Q8 — out of scope). No scroll-linked scrubbing anywhere on the page (library v0.2) — the story scene paces itself with in-view triggers, not scroll position. No voiceover track for the 60-second explainer in v0.1 — timed captions stand in for the voiceover (§4.5, §11 Q7).

## 3. Site structure — the six acts

One page, six acts, in this order. Each act is a `<section>` with an `id` and a heading; the sticky header (§5.4) links to all six. Every act shows its configs — nothing on the page moves without its config visible or one click away.

### 3.1 Act 1 — Hero

**What the visitor sees.** Eyebrow, display headline, subcopy, two CTAs, a featured card with a mini code sample and the live size badge, and a ken-burns image panel. The whole act arrives on load as one sequence — it is the first thing the library ever does in front of a visitor, so it must be the best thing on the page.

**Exact copy (locked).**

- Eyebrow (below the title, #77): `V0.1.0` — just the version number, injected at build time from `package.json` (`V{{ANIMIN_VERSION}}` in the source; never hardcoded, §7.3).
- Headline (two lines, staggered): `Animin` / `Mighty Tiny Animation Library` — five `.word` spans, so the stagger runs over five words.
- Subcopy: `Animin is the most versatile animation library on the web. And the smallest. Zero dependencies. Add motion to your apps with 17 presets.`
- Primary CTA: `See it move` (anchor to #gallery). Secondary CTA: `npm i @samirdamle/animin` (copies the install command, §6.4).
- Featured card: a code sample (`import { animin } from "@samirdamle/animin"` + one `directional fade` call) above the size badge. The badge reads the measured core size, injected at build time (§7.3) — never a hardcoded number.
- Image panel: a single square image with a fast `ken-burns` drift (5 s, `alternate`, scale 1.3). The image is the story-scene lead image (§4.4), reused so the page pays for one hero image, not two. The panel carries a visible label naming the effect and its config (see the ken-burns paragraph below) — an unlabelled drifting photo reads as a static picture, and the label is what makes the treatment legible.

**What it demonstrates.** Staggered entrances (`directional fade`, stagger gap 80, `from: "first"`), hero composition, image treatment (`ken-burns`), restraint (the badge pulses once — `pulse`, repeat 1 — and then stops; nothing loops on the hero).

**What the visitor can do.** Watch it arrive; replay it (replay button re-runs the sequence from the top); open "View config" to see the exact timeline JSON.

**Timeline (library §3.3 schema form, serial):**

```json
{ "mode": "serial", "steps": [
  { "config": { "mode": "parallel", "stagger": { "gap": 80 }, "steps": [
    { "target": "#hero-headline .word:nth-of-type(1)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#hero-headline .word:nth-of-type(2)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#hero-headline .word:nth-of-type(3)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#hero-headline .word:nth-of-type(4)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#hero-headline .word:nth-of-type(5)", "config": { "preset": "fade", "direction": "top", "duration": 600 } }
  ] } },
  { "target": "#hero-eyebrow", "config": { "preset": "fade", "duration": 500 } },
  { "target": "#hero-subcopy", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 100 } },
  { "target": "#hero-ctas", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 150 } },
  { "target": "#hero-card", "config": { "preset": "zoom", "duration": 600, "delay": 200 } },
  { "target": "#hero-badge", "config": { "preset": "pulse", "duration": 500, "repeat": 1, "delay": 400 } }
]}
```

Total duration is computed (§3.3 Rule L), never declared. Headline words are separate `<span class="word">` elements so the stagger has targets. The staggered words are a nested parallel sequence — one step per word, with the stagger on the nested sequence (library §3.3): stagger is sequence-level, never a step-config field, so a step config carrying `stagger` would fail validation. **The ken-burns image is deliberately NOT a step in this sequence:** it runs as its own load-triggered animation (`{ "preset": "ken-burns", "duration": 5000, "scale": 1.3 }` on `#hero-image`, started by its own `animin()` call, not by the sequence). A 5 s step inside a serial sequence would hold up every step after it — the badge pulse would not fire until the drift finished. The image drifts in parallel with the sequence from page load. **The demo override (#73):** the preset default is the slow 12 s drift at scale 1.15 (library §8.4) — the demo runs it at 5 s and scale 1.3 so the zoom reads in the first seconds instead of drifting almost imperceptibly (15% over 12 s is ~1.25% per second; measured on the gallery card, the 64 px sample grew 0.11–1.24 px per second). The preset default is unchanged; only the demo's configs override it. **Square (#73):** the image is square (`aspect-ratio: 1 / 1`, `object-fit: cover`) — and `height: auto` is load-bearing, not cosmetic: the `<img>` tags carry `height="675"` attributes, and a definite height from the attribute makes `aspect-ratio` a no-op, so the images rendered 675 px tall on every viewport (a 728 px hero panel at 360 px). With `height: auto` the aspect ratio governs and the square shrinks with the column (312 px at 360 px).

**Labelling (added #61).** The image panel carries a visible `<figcaption>`: `ken-burns — a fast zoom and pan · 5 s, alternate, looping`, and the hero's shown config lists the parallel animation alongside the timeline (`{ "target": "#hero-image", "config": { "preset": "ken-burns", "duration": 5000, "scale": 1.3 } }` — the swing and forever repeat are the preset's defaults, library §8.4). The label and the listing are the same fact in two places: the effect is named where it is seen and where its config is read. The story chapter images (§4.4) carry no such label — their figcaptions are the narrative, and the drift there is ambient, not the demonstration. **Clipping.** The image wrapper clips (`overflow: hidden`): the drift scales the image to 1.3×, and without the clip the zoom spills past the frame — measured at 360 px, it covered the top ~20 px of the Replay button below for the second half of each drift (peak overlap ≈ 1,800 px²). The same clip applies to every animated image wrapper (`.hero-scene-image-wrap`; `.story-chapter` already clips). **But the figure/card clip is not enough (#84):** the figcaption lives INSIDE the same figure/card, below the image, so the figure's border box — the clip boundary — sits below the caption, and at the 1.3× peak the image painted over its own caption (hero 12,716 px² at 360 px, 15,492 px² at 390 px; story chapters 8,021–12,379 px²). The clip has to sit on the image's box: each ken-burns `<img>` is wrapped in a `.kb-clip` div (`overflow: hidden`, same rounded corners) that cuts the drift at the image's border box, with the figcaption outside the wrapper. **Story chapters clip at the card (#73) — and at the image box (#84):** the `ken-burns` attributes sit on each chapter `<img>`, not the `<figure>` — the chapter card (`.story-chapter`, `overflow: hidden`) clips the 1.3× drift at the card's border box, so nothing paints past the card over the chapter title below, and the `.kb-clip` wrapper clips it at the image's box, so the caption below the image never gets painted over. Wired onto the figure, the whole card drifted and at the 1.3× peak its visual box spilled 15 px over the chapter title below (measured at 360 px in Chromium, peak overlap 4,614 px² — the 32 px grid gap absorbed the 1.15× spill but not the 1.3× one; screenshot-verified: the card's background struck through the "Morning — the city wakes" heading). `.story-frame` carries `overflow: hidden` as well, which holds the drift inside the column.

### 3.2 Act 2 — Preset gallery

**What the visitor sees.** All 17 presets (§8 of the library spec) on 18 tiles in a grid (#150): plain Fade and Directional fade are separate tiles over the one `fade` preset (Direction sets travel); Zoom, Blur, and Wipe flip with Mode. Page-turn (#110) Direction sets the hinge edge (Left/Right only). Shake (#115) follows all four directions (Up/Down shake vertically, Left/Right horizontally). Bounce (#116) bounces toward all four; spin (#116) is Left/Right only (Right clockwise, Left anticlockwise; Up/Down ignored). The catalogue is 17 core presets. Each tile: preset name + family, a live sample element, the config as JSON collapsed by default to one ellipsis-truncated line with a per-tile Show/Hide code toggle revealing the full `<pre>` (#99), and a copy button visible in both states. There are no animation controls on the tiles: every control lives in one shared panel (§6.1).

**What it demonstrates.** The complete v0.1 catalogue (§8 of the library spec) with the panel defaults applied on load (#134: duration 4000 ms on every tile, distance 100 px and stagger gap 320 ms where they apply; the Ken Burns tile keeps its scale 1.3 demo override, §3.1, #73, at the panel duration). Enter/exit presets are usable in both directions (library §3.1 Rule M — the Enter/Exit buttons replay the same preset with `mode` flipped, which is itself the demonstration that direction is a parameter, not a name); direction-neutral presets ignore Mode. One panel driving 18 tiles is itself the demonstration that the config is data: the same shared state, applied to every preset where the control applies. **Copy honesty (#119):** the gallery intro states the coverage plainly — Duration, Delay, Easing, and Loop apply to all 18 tiles; Mode to 8; Direction to 7 (two Left/Right only); Distance to 5 (Directional fade, Shake, Bounce, Float, Assemble); Stagger gap to 1 (Assemble) — and names the per-tile code as the source of truth. A Mode flip never swaps the panel duration (#119's panel-set rule; the duration is always set since the #134 applied default).

**What the visitor can do.** Tune any parameter in the panel and watch the shown config update live on every tile it applies to — and the animations play automatically on every change (#100): releasing a slider replays all tiles with the new values, and easing / Mode / Direction / Loop taps replay immediately (Play remains for an on-demand replay while Loop is off); click any tile to replay just that one; flip enter/exit and replay; switch Direction and watch the Directional fade tile change preset and the Wipe tile change edge; turn Loop on and watch everything repeat; copy any tile's config; trigger one tile without disturbing any other (each tile owns its animation instance; replay cancels per the `interrupt: "cancel"` default).

**Layout (locked).** At ≥ 1100 px the gallery section is two columns: the panel in a fixed-width left column (~320 px) and the tiles in the right column. The panel is `position: sticky` within the gallery section (`top: 80px` — 64 px header + 16 px gap), so it sticks while the visitor scrolls the tiles and scrolls away with the section. The panel's Direction, Mode, and Easing buttons are segmented groups (§6.1, #98). Below 1100 px the panel is not on the page: the controls live in a bottom sheet and a fixed bottom bar (§6.1, mobile). No third breakpoint is added — the panel engages at the existing 1100 px breakpoint (§5.5: breakpoints at 720 px and 1100 px only).

**Rules (locked).**

- The gallery is generated from `presets.json` (library §14.2, §8.6) — the tiles are rendered from the same data as the TypeScript registry, so the gallery can never drift from the catalogue. Every preset is reachable from the gallery: directly as its own tile, or from its group tile's Direction / Mode controls (Fade: Direction; Wipe: Direction for the edge, Mode for in/out). A preset unreachable from any tile is a bug; the build fails if a grouped preset disappears from `presets.json`.
- Tile sample elements are deliberately boring (a plain square / line of text) so the motion, not the prop, is what the visitor judges.
- The tiles grid is 1 column on phones, 2 at ≥ 720 px, 3 at ≥ 1100 px (§5.5) — unchanged counts; at ≥ 1100 px the three columns live in the right column beside the panel. The density gain comes from removing the per-tile control rows, not from shrinking the samples: tile sample areas keep their current size, so the motion stays readable.
- The tile code is collapsed by default (#99): one line — the compact JSON, truncated with an ellipsis — plus a real Show code button (`aria-expanded`); expanding reveals the full `<pre>`, which wraps (`white-space: pre-wrap`) so a long compact JSON never overflows its tile, with a Hide code button to collapse again. The toggle is per tile, independent, and not persisted — a fresh load is all collapsed, and there is no expand-all. The copy button stays visible in both states and copies the exact single-line JSON without expanding. The sample does not shrink; the density gain comes from the code row. Gallery tiles only — the playground editor and the scene View config toggles are unchanged.

### 3.3 Act 3 — Use-case scenes

Six scenes, each a complete artefact (§4). Order on the page: website hero → presentation → explainer → story → UI micro-interactions → coverflow. Each scene has a heading, a one-line "what this proves" caption, the live scene, a replay button (coverflow: Previous/Next + readout instead), and a "View config" toggle showing the exact configs behind it.

### 3.4 Act 4 — Playground

**What the visitor sees.** A JSON config editor (a `<textarea>`, monospace, with the `directional fade` config as the starter text), a live preview element (a card with a headline and a line of body text), a "Run" button, and two copy buttons: "Copy JSON" and "Copy attributes".

**What it demonstrates.** The config-is-data promise: the same JSON an agent generates is what a human pastes here, and it moves. Invalid input demonstrates the error format (library §3.4): the playground validates with `animin.validate()` and renders the error exactly as `AniminError: <field>: <problem>. <fix>.` — field named, fix concrete — never a bare "invalid config".

**What the visitor can do.** Edit the JSON, run it, watch the preview, copy either spelling. The attribute form is generated from the config by the same field mapping as library §10.2 (one-to-one with §3.1 field names); if the config uses custom `effects` (not a preset), the attribute form shows `data-animin="custom"` with the JSON-encoded effects and a note that the JS API is the recommended path for custom effects (library §10.2). The playground also carries a live sequence-string example (library §10.4): an in-view card declared entirely in one `data-animin` string — `(directional fade dst:24 dur:600ms eas:s ent + wipe dir:u dur:600ms) | zoom dur:400ms del:200ms out | directional fade dur:400ms ent` — wired by the same `scan()` as the story scene, with the string shown beside it.

### 3.5 Act 5 — The 60-second explainer

**What the visitor sees.** A player (play / pause / restart, progress bar, chapter markers) and a stage: an SVG diagram of "How Animin works" (config → compiler → browser) that builds itself, with captions timed to the build and one image treatment mid-way. Total runtime 60 s, computed from the steps (library §3.3 Rule L) — the player displays the computed total, and the spec locks the chapter plan in §4.5.

**What it demonstrates.** The library spec §14.6 acceptance test, in public: a 60-second explainer sequence — SVG diagram builds, image treatment, text reveals, timed to a voiceover. The voiceover in v0.1 is timed captions (§2, §11 Q7); the timeline is the artefact an agent would generate.

**What the visitor can do.** Play, pause, restart; click a chapter marker to jump to that chapter (the player seeks by finishing all steps before the chapter and playing from it — the Timeline has no seek, so jump = `finish()` up to the chapter boundary, then `play()`; §6.3).

### 3.6 Act 6 — Principles & proof

**What the visitor sees.** Four proof panels + the install block:

1. **Size** — the live core-size badge (same injected value as the hero, §7.3) with the line "Core ≤ 24,576 bytes gzipped. Measured on every change; a stale figure is a bug."
2. **Determinism** — "Same config, same motion, every time. No counters, no randomness, no time-of-day dependence." Beside it, the same config rendered twice, side by side, playing in sync.
3. **Comparison** — the library §13 comparison table (numbers marked TBD-measured until measured; no invented competitor sizes, ever).
4. **Reduced motion** — a live demo of the §12 degradation: the same animation twice, once normal and once with the toggle on.

Then the install block: `npm install @samirdamle/animin` with a copy button, plus links to GitHub, the README, the product brief, and the library spec.

**What it demonstrates.** That the claims on the rest of the page are checkable: size, determinism, honest comparison, motion that respects the user.

## 4. Use-case scenes in full

Each scene is a buildable unit: layout, real copy, the exact timeline config (library §3 schema form), and its dependency. All scene configs live as data in `demo/src/scenes/` (§7.1) — one module per scene, each exporting its timeline JSON and its wiring function. No scene hardcodes motion in JS that the config could express.

### 4.1 Scene A — Website hero: "feature the thing"

**Layout.** A self-contained hero inside a framed panel (so it reads as an example, not as the page itself): left column copy, right column featured card + image. Max width 960 px, panel background `--dm-panel`, 24 px radius, 1 px border.

**Exact copy (locked).**

- Eyebrow: `Nimbus — project management, minus the noise`
- Headline: `Ship the week.` / `Not the status meeting.`
- Subcopy: `Nimbus turns your team's scattered updates into one calm plan. No stand-ups, no status threads, no guessing what shipped.`
- CTAs: `Start free` (primary) / `Watch it work` (secondary)
- Featured card: `This week — 3 ships, 0 meetings` with three small rows: `Checkout redesign — shipped Tue`, `Onboarding flow — shipped Thu`, `Mobile nav — shipping Fri`.
- Badge on the card: `New` (pulses once).

**Timeline (serial; headline words stagger):**

```json
{ "mode": "serial", "steps": [
  { "target": "#scene-hero .eyebrow", "config": { "preset": "fade", "duration": 500 } },
  { "config": { "mode": "parallel", "stagger": { "gap": 70 }, "steps": [
    { "target": "#scene-hero .headline .word:nth-of-type(1)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(2)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(3)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(4)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(5)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(6)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#scene-hero .headline .word:nth-of-type(7)", "config": { "preset": "fade", "direction": "top", "duration": 600 } }
  ] } },
  { "target": "#scene-hero .subcopy", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 100 } },
  { "target": "#scene-hero .ctas", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 150 } },
  { "target": "#scene-hero .card", "config": { "preset": "zoom", "duration": 600, "delay": 200 } },
  { "config": { "mode": "parallel", "stagger": { "gap": 90 }, "steps": [
    { "target": "#scene-hero .card .row:nth-of-type(2)", "config": { "preset": "fade", "direction": "top", "duration": 500 } },
    { "target": "#scene-hero .card .row:nth-of-type(3)", "config": { "preset": "fade", "direction": "top", "duration": 500 } },
    { "target": "#scene-hero .card .row:nth-of-type(4)", "config": { "preset": "fade", "direction": "top", "duration": 500 } }
  ] } },
  { "target": "#scene-hero .badge", "config": { "preset": "pulse", "duration": 500, "repeat": 1, "delay": 300 } },
  { "target": "#scene-hero .image", "config": { "preset": "ken-burns", "duration": 5000, "scale": 1.3 } }
]}
```

Both staggered groups are nested parallel sequences (library §3.3), one step per element with the stagger on the nested sequence — stagger is sequence-level, never a step-config field. The card rows start at `:nth-of-type(2)`: they follow the card title, which is the first of its type among its siblings.

**Depends on:** library steps 2–5 (schema, compiler, primitives, composition) + step 9 (presets). Attribute surface not required — this scene is wired in JS to show the JS spelling.

### 4.2 Scene B — Presentation: "build the slide"

**Layout.** A three-screen mini-deck in a 16:9 frame (max width 960 px). Screen indicator `1 / 3` top-right. Advance by click, ArrowRight/Space, or the "Next" button; ArrowLeft goes back. Each screen is a step in one serial sequence; going back replays the previous screen's entrance (cancel + replay, per `interrupt: "cancel"`).

**Exact copy (locked).**

- Screen 1 (title): eyebrow `Animin — why small wins` · headline `Small is a feature.` · subcopy `Not a limitation.`
- Screen 2 (three panels, arriving one by one): `The browser is the engine` — `CSS and WAAPI do the moving. JS only configures.` · `Config is data` — `One JSON shape, from JS, HTML, or an AI agent.` · `Size is a feature` — `24,576 bytes, enforced by a test. Every byte earns its place.`
- Screen 3 (closing): big number `24 kB` (emphasis: `pulse` + `heartbeat` on reveal) · headline `The smallest big animation library.` · subcopy `npm i @samirdamle/animin`

**Timeline (one serial sequence per screen; screens are steps of a parent sequence):**

```json
{ "mode": "serial", "steps": [
  { "target": "#deck-s1 .eyebrow", "config": { "preset": "fade", "duration": 500 } },
  { "target": "#deck-s1 .headline", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#deck-s1 .subcopy", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 120 } },
  { "config": { "mode": "parallel", "stagger": { "gap": 150 }, "steps": [
    { "target": "#deck-s2 .panel:nth-of-type(1)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#deck-s2 .panel:nth-of-type(2)", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#deck-s2 .panel:nth-of-type(3)", "config": { "preset": "fade", "direction": "top", "duration": 600 } }
  ] } },
  { "target": "#deck-s3 .bignum", "config": { "preset": "zoom", "duration": 600 } },
  { "target": "#deck-s3 .bignum", "config": { "preset": "heartbeat", "duration": 700, "delay": 100 } },
  { "target": "#deck-s3 .headline", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#deck-s3 .subcopy", "config": { "preset": "fade", "direction": "top", "duration": 600, "delay": 120 } },
  { "target": "#deck-s3", "config": { "preset": "wipe", "duration": 500 } }
]}
```

Note: the `wipe` on `#deck-s3` is the screen transition itself (the closing screen wipes in over screen 2); the deck's screen advance is manual, so the sequence is driven step-by-step with `trigger: { "type": "manual" }` on each screen's steps — the player is the visitor's click, not a clock.

**Depends on:** library steps 2–6 (schema through triggers) + step 9 (presets). This scene is Animin-driven, Walkdown-inspired, not Walkdown itself (§11 Q4).

### 4.3 Scene C — Explainer: "draw the diagram" (Confusion Matrix)

**Layout.** Left: an SVG 2×2 confusion matrix (480 × 360 viewBox) with grid lines, row/column labels, and four cell labels. Right: a caption column where one caption at a time is visible, in step with the build. Play/pause/restart controls under the diagram.

**Exact copy (locked).** The diagram labels are verbatim: rows `Actual: Yes` / `Actual: No`, columns `Predicted: Yes` / `Predicted: No`, cells `True Positive` / `False Negative` / `False Positive` / `True Negative`. Captions:

1. `A confusion matrix sorts every prediction into one of four boxes.`
2. `True Positive — the model said yes, and it was yes. The good kind of right.`
3. `False Negative — the model said no, and it was yes. The miss that hurts most.`
4. `False Positive — the model said yes, and it was no. A false alarm.`
5. `True Negative — the model said no, and it was no. Quietly correct.`
6. `Four boxes. Every classifier you will ever meet, graded the same way.`

**Timeline (serial, `draw-in` + the assemble expansion + caption reveals):**

```json
{ "mode": "serial", "steps": [
  { "config": { "mode": "parallel", "stagger": { "gap": 120 }, "steps": [
    { "target": "#cm-grid path:nth-of-type(1)", "config": { "preset": "draw-in", "duration": 1200 } },
    { "target": "#cm-grid path:nth-of-type(2)", "config": { "preset": "draw-in", "duration": 1200 } },
    { "target": "#cm-grid path:nth-of-type(3)", "config": { "preset": "draw-in", "duration": 1200 } }
  ] } },
  { "config": { "mode": "parallel", "stagger": { "gap": 80 }, "steps": [
    { "target": "#cm-label-col-yes", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-label-col-no", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-label-row-yes", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-label-row-no", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-cell-tp", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-cell-fn", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-cell-fp", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
    { "target": "#cm-cell-tn", "config": { "preset": "fade", "direction": "top", "duration": 600 } }
  ] } },
  { "target": "#cm-cap-1", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#cm-cell-tp", "config": { "preset": "pulse", "duration": 500 } },
  { "target": "#cm-cap-1", "config": { "preset": "fade Exit", "mode": "out", "duration": 400, "fill": "forwards" } },
  { "target": "#cm-cap-2", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#cm-cell-fn", "config": { "preset": "pulse", "duration": 500 } },
  { "target": "#cm-cap-2", "config": { "preset": "fade Exit", "mode": "out", "duration": 400, "fill": "forwards" } },
  { "target": "#cm-cap-3", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#cm-cell-fp", "config": { "preset": "pulse", "duration": 500 } },
  { "target": "#cm-cap-3", "config": { "preset": "fade Exit", "mode": "out", "duration": 400, "fill": "forwards" } },
  { "target": "#cm-cap-4", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#cm-cell-tn", "config": { "preset": "pulse", "duration": 500 } },
  { "target": "#cm-cap-4", "config": { "preset": "fade Exit", "mode": "out", "duration": 400, "fill": "forwards" } },
  { "target": "#cm-cap-5", "config": { "preset": "fade", "direction": "top", "duration": 600 } },
  { "target": "#cm-cap-5", "config": { "preset": "fade Exit", "mode": "out", "duration": 400, "fill": "forwards" } },
  { "target": "#cm-cap-6", "config": { "preset": "fade", "direction": "top", "duration": 600 } }
]}
```

The labels step is the assemble expansion, spelled out by hand: `sequence()` now expands an `assemble` step at runtime (library §11; core follow-up #49, merged as PR #55), so the demo could write it as a single `assemble` step — the hand-spelled form below stays as it is. The expansion is a nested parallel `directional fade` stagger over the container's eight element children (the four row/column labels and the four cell labels), gap 80, 600 ms each — exactly what `assemble` does, same effect, same timing. The step totals 7 × 80 + 600 = 1,160 ms, so the scene total is 10,200 ms, not the 9,640 ms a bare `assemble` step would count.

Captions cross-fade: each caption's `directional fade` is preceded by the previous caption's `fade Exit` (`mode: "exit"`, 400 ms) — the sequence shows one caption at a time. Cell `pulse` highlights the box the current caption is about. Grid lines are `SVGGeometryElement` paths, so `draw-in` applies (library §11); the group labels use the assemble expansion.

**Fill rule (added #61).** Every caption fade Exit step carries `fill: "forwards"`. A fade Exit with the default `both` fill applies its from-state (opacity 1) backwards during its delay — and a later-created animation wins the composite, so the fade Exit un-hides the caption before its turn: measured at rest, captions 1–5 were all visible (opacity 1.00), and mid-run every not-yet-faded caption stayed visible alongside the current one. With `fill: "forwards"` the fade Exit contributes nothing before it runs, the directional fade's backwards fill (opacity 0) holds the caption hidden, and exactly one caption is visible at a time.

**Resting state (added #61).** A stage never presents empty or with overlapping text. At rest (before Play) the CM stage shows the completed diagram — grid drawn, labels shown — and caption 1 only. Mechanism: the wire function builds the paused timeline, then finishes the starting-frame animations (the 3 grid draw-ins, the 8 label directional fades, caption 1's directional fade — the first 12 animations in schedule order). Play on a fresh timeline restarts them via `Timeline.restart()` (library §9.2, #66): `play()` resumes and skips finished steps, so the diagram redraws from the top only through `restart()`. Restart rebuilds and re-applies the same finish. The count is pinned in tests by the timeline's step structure, so reordering the timeline fails loudly instead of silently finishing the wrong animations.

**Depends on:** library steps 2–7 (schema through SVG handling) + step 9 (presets). This is the hardest SVG case on the page, deliberately: if `draw-in` + the assemble expansion work here, they work anywhere.

### 4.4 Scene D — Story: "tell it in pictures"

**Layout.** Three chapters, full-width within the page (max width 960 px). Each chapter: a full-bleed square image (1:1, `ken-burns` drift), a chapter title wiping in, a caption fading up on scroll (in-view trigger, threshold 0.2, `once: true`).

**Exact copy (locked).** A journey narrative — a day in a city:

- Chapter 1 — title `Morning — the city wakes` · caption `The first light finds the river before the streets do.`
- Chapter 2 — title `Midday — the work` · caption `By noon the city is all motion: hands, wheels, windows, weather.`
- Chapter 3 — title `Evening — the return` · caption `The light goes gold, the streets slow down, and the day files itself away.`

**Images [Proposal].** `picsum.photos` with fixed IDs (deterministic URLs, free to use, no generation cost, no licensing): chapter 1 `https://picsum.photos/id/1015/1200/675`, chapter 2 `https://picsum.photos/id/1016/1200/675`, chapter 3 `https://picsum.photos/id/1018/1200/675`. The builder must verify each URL returns 200 and swaps the ID if any 404s — the IDs are a proposal, not a guarantee. Images load lazily (`loading="lazy"`, excluded from the first-load budget, §10.2); if an image fails to load, the chapter still renders on a coloured panel and the `ken-burns` treatment still applies to the image element — a missing photo never breaks the scene.

**Timeline per chapter (attribute surface — declarative markup, not JS):**

```html
<figure>
  <img src="https://picsum.photos/id/1015/1200/675" alt="River at dawn" loading="lazy"
       data-animin="ken-burns" data-animin-duration="5000" data-animin-scale="1.3"
       data-animin-trigger="in-view" data-animin-once="true">
  <figcaption data-animin="fade" data-animin-direction="top" data-animin-trigger="in-view">…</figcaption>
</figure>
<h3 data-animin="wipe" data-animin-trigger="in-view">Morning — the city wakes</h3>
```

The `ken-burns` attributes sit on the `<img>`, not the `<figure>` (#73): the chapter card (`.story-chapter`, `overflow: hidden`) clips the 1.3× drift at the card's border box, so the image zooms inside its card and nothing paints past the card. The caption is protected separately (#84): the figcaption lives inside the card below the image, so the card's border box sits below it and the 1.3× image painted over it (8,021–12,379 px² at 360 px) — each `<img>` is wrapped in a `.kb-clip` div (`overflow: hidden`, same rounded corners) that cuts the drift at the image's own box. Wired onto the figure, the whole card drifted — image and caption — and at the 1.3× peak its visual box spilled 15 px over the chapter title below (measured at 360 px in Chromium, peak overlap 4,614 px²; the 32 px grid gap absorbed the 1.15× spill but not the 1.3× one). `.story-frame` carries `overflow: hidden` as well, which holds the drift inside the column.

**Depends on:** library steps 2–10 (schema through attribute surfaces) — this scene is the attribute-surface showcase: its motion is declared in markup, and `animin.scan()` wires it.

### 4.5 Scene E — The 60-second explainer: "how Animin works"

**Layout.** A player above a stage. Stage: an SVG diagram of three nodes — `Config` (a JSON document), `Compiler` (an arrow), `Browser` (a window) — with a caption line beneath. Player: play / pause / restart, progress bar, chapter markers (5 chapters).

**Chapters and captions (locked; total 60 s, computed from steps):**

| # | Chapter | Time | Caption | Motion |
|---|---|---|---|---|
| 1 | The config | 0–10 s | `Everything starts as data. One JSON object says what moves, how, and when.` | `directional fade` on the Config node + caption |
| 2 | The compiler | 10–25 s | `The compiler turns that config into native animation work — keyframes, variables, timing.` | `draw-in` on the arrow path; the assemble expansion on the compiler labels (three `<text>` children, `directional fade` 600 ms, staggered 80 ms) |
| 3 | The browser moves | 25–40 s | `Then it steps aside. CSS and the Web Animations API do the moving — no ticker, no per-frame JS.` | The Browser node `zoom`; a sample element loops `float` |
| 4 | The diagram builds | 40–52 s | `The same engine draws diagrams, assembles groups, and staggers a hundred targets.` | the assemble expansion over the diagram's six children (`directional fade` 600 ms, staggered 80 ms); `directional fade` captions |
| 5 | The payoff | 52–60 s | `One tiny core. Mighty Tiny Animation Library.` | Caption 5 fades out before the payoff fades up (the payoff replaces it — same words, larger type — so the two must never share the stage); headline `directional fade`; size badge `pulse` once |

**Timeline (serial, `at` offsets pin chapters; total computed = 60,000 ms):** chapter steps use `at` (0, 10000, 25000, 40000, 52000) with durations that sum to the chapter lengths above; every step is an `AnimationConfig` or nested `SequenceConfig` per library §3.3. The player seeks by chapter (§6.3). Captions are the voiceover stand-in in v0.1 (§2); a real voiceover track is a later addition (§11 Q7), not a v0.1 promise.

**One caption at a time (added #61).** The caption fade Exit steps all carry `fill: "forwards"` (the rule in §4.3 — same composite mechanism). Chapter 5 gains the fade Exit the timeline was missing: caption 5 fades out (400 ms) before the payoff fades up, and the closing badge delay drops 5,900 → 5,500 ms, so the total stays exactly 60,000 ms. Chapter 4's assemble expansion is split in two inside one nested parallel sequence: the five already-shown children fade up with `fill: "forwards"` (stagger 80, offsets 0–320), and the dots fade up with the default fill at offset 400. The split keeps the same stagger slots and the same 1,000 ms total — but without it, the assemble step's backwards fill (opacity 0, delay 40 s) masks the completed chapters 1–3 and the stage stays blank until 0:40 (measured: every diagram group read opacity 0.00 at 0:10 and 0:25, and the diagram only appeared at 0:40). With the split, the diagram builds progressively from 0 s and re-assembles at 0:40 as the chapter's beat.

**Resting state (added #61).** Same rule as §4.3: at rest the stage shows the Config node and caption 1 only. The wire function finishes the first two animations (Config directional fade, caption 1 directional fade) after building the paused timeline; Play on a fresh timeline restarts them via `Timeline.restart()` (library §9.2, #66). The player's seek and restart paths rebuild through the same helper, so the rest state is re-applied on every rebuild.

**Depends on:** library steps 2–10 + the §14.6 acceptance test. This act *is* the acceptance test, played in public.

### 4.6 Scene F — UI micro-interactions: "the small stuff, done right"

**Layout.** A row of realistic controls in one panel: two buttons, a card, a toggle, a toast demo (button triggers the toast), a loading spinner. Each control is labelled with its two-line config.

**Exact behaviours (locked).**

- Primary button: hover lifts (`translate` y −2, 200 ms, `smooth`) and reverses on leave; press scales to 0.98 while held. Config: `{ "effects": [{ "name": "translate", "from": { "y": 0 }, "to": { "y": -2 } }], "duration": 200, "trigger": { "type": "hover" } }` — a translate-only effect, not the `directional fade` preset: a hover-triggered animation is created paused at time 0 with fill `both`, so `directional fade`'s from-state (opacity 0) would leave the button invisible at rest. The translate-only effect's from-state is y 0, so the button sits naturally at rest. The same effect runs with a `focus` twin (`trigger`: `{ "type": "focus" }`) — §5.5, no hover-only information. Micro-distances are the point: 2 px, not 24.
- Card: hover rises (`translate` y −4 + shadow via CSS colour change only, 200 ms) and settles on leave.
- Toggle: the knob slides (`translate` x, 200 ms) on click; state is a real `aria-pressed` toggle, not a visual fake.
- Toast: triggered by a button; enters with `directional fade` (400 ms), exits with `fade Exit direction top` (`mode: "exit"`, 400 ms) after 3 s or on dismiss. Second trigger while the toast is showing uses `interrupt: "finish"` (the showing toast finishes, then the new one enters) — the two interrupt modes are demonstrated side by side with a toggle: `cancel` vs `finish`.
- Spinner: `spin`, 1000 ms, `linear`, infinite — the one place a loop is honest, because the motion *is* the content (library §12 `reducedMotion: "off"` is *not* used here; under reduced motion the spinner renders statically, per the §12 default).

**Depends on:** library steps 2–6 (schema through triggers) + step 9 (presets). Micro-distances and micro-durations are the point: the scene proves the library is precise at 200 ms, not only at 600 ms.

### 4.7 Scene G — Coverflow: "3D perspective cards" (#109)

**Layout.** A stage frame with 7 cards stacked centred in one grid cell (CSS layout only; the stage clips side-card bleed so the page never overflows), Previous/Next buttons, and an `n / 7` readout. Starts centred at 4 / 7.

**Exact behaviours (locked).**

- Centre card flat (`rotateY(0)`), side cards in 3D perspective via one `coverflow(stage, { active: 3, angle: 45, perspective: 1000, spacing: 0.55, depth: 140, scale: 0.88, opacity: 0.72, visible: 3, duration: 600, easing: "smooth" })` call per change (library §9.6 defaults, spelled out in "View config").
- The demo is the host: Previous/Next, click a side card to centre it, arrow keys when the stage is focused. No drag/swipe in v1. Previous/Next disable at the ends.
- Disclosure (#119): one line in the scene states the gallery panel doesn't drive this scene — the host owns the input.
- Demo CSS contains no `@keyframes` motion of its own (§7.4 grep); all motion through Animin. The reduced-motion toggle (§6.5) switches the scene to the flat static layout.

**Depends on:** the `tilt` primitive (#108) + `coverflow()` helper (library §9.6).

## 5. Styling system

### 5.1 Design tokens [Proposal — accent decided by the contrast computation below]

Tokens live in `demo/src/tokens.css` as CSS custom properties on `:root` (light) and `[data-theme="dark"]`. All demo CSS uses tokens, never raw values. The library's own `--an-*` variables are separate and untouched.

| Token | Light | Dark |
|---|---|---|
| `--dm-paper` (page background) | `#FAFAF7` | `#18181C` |
| `--dm-panel` (cards, scenes) | `#FFFFFF` | `#202024` |
| `--dm-ink` (primary text) | `#1B1B18` | `#F5F5F0` |
| `--dm-ink-muted` (secondary text) | `#5C5C57` | `#9A9AA0` |
| `--dm-line` (borders, dividers) | `#E6E4DC` | `#333338` |
| `--dm-accent` | `#5B5BD6` | `#8B8BF0` (lightened — see below) |
| `--dm-accent-ink` (text on accent) | `#FFFFFF` | `#18181C` |
| `--dm-code-bg` | `#F0EEE6` | `#26262B` |
| `--dm-radius` | `24px` (panels) / `12px` (cards) / `999px` (pills, buttons) |
| `--dm-space` | `8px` base unit; section padding `clamp(48px, 8vw, 96px)` vertical |
| `--dm-max` | `1080px` content max-width (the page is a reading experience, not full-bleed — contrast with Walkdown's full-width presenter rule, which does not apply here) |

**Accent decision — computed, not claimed.** WCAG contrast ratios were computed from the hex values (relative-luminance formula, WCAG 2.1):

| Pair | Ratio | Verdict |
|---|---|---|
| Iris `#5B5BD6` on paper `#FAFAF7` | **5.13:1** | Passes AA for normal text (4.5:1) and AAA for large text |
| Iris `#5B5BD6` on white panel `#FFFFFF` | **5.37:1** | Passes AA |
| Ink `#1B1B18` on paper `#FAFAF7` | **16.51:1** | AAA |
| Muted `#5C5C57` on paper `#FAFAF7` | **6.43:1** | Passes AA |
| Iris `#5B5BD6` on dark bg `#18181C` | **3.30:1** | **Fails AA for normal text** — iris cannot be the dark-theme accent as-is |
| Lightened iris `#8B8BF0` on dark bg `#18181C` | **5.94:1** | Passes AA |
| Lightened iris `#8B8BF0` on dark panel `#202024` | **5.45:1** | Passes AA |
| Muted `#9A9AA0` on dark bg `#18181C` | **6.33:1** | Passes AA |

**Decision: iris violet `#5B5BD6` is the accent — it passes AA on the light theme, so the strategy's proposal stands.** The dark theme uses the lightened `#8B8BF0` (same hue family, lifted until it passes AA on both dark surfaces). **The strategy's fallback is rejected for text: warm coral `#E85D3D` on paper computes to 3.31:1 — it fails AA for normal text** (it only passes the 3:1 large-text threshold). Coral may be used for large display text or non-text decoration only, never for body text, links, or buttons. If Samir prefers coral anyway, the spec must be amended to restrict it to large text and the button/ink colours reworked — the default stays iris.

### 5.2 Type scale [Proposal]

- **Display:** Bricolage Grotesque, `clamp(44px, 8vw, 88px)`, weight 600, line-height 1.05, letter-spacing −0.02em. Hero headline only.
- **Section headings:** Bricolage Grotesque, `clamp(28px, 4vw, 40px)`, weight 600, line-height 1.1.
- **Body:** Inter, `17px`, line-height 1.6. **Minimum body size 16 px** — nothing on the page renders below 16 px (small labels are 14 px only for `aria`-adjacent captions, never for reading copy; the 12 px floor from Walkdown does not apply to a reading page).
- **Code/config:** `ui-monospace, "SF Mono", "Cascadia Code", Menlo, monospace`, `14px`, line-height 1.55.
- **Fonts:** Google Fonts (Bricolage Grotesque 600; Inter 400, 600) with `display=swap`, system fallback (`system-ui, sans-serif` for display; system-ui for body). If fonts fail to load, the page is fully usable on fallbacks — no layout shift dependency: `font-display: swap` plus matching fallback metrics via `size-adjust` is out of scope for v0.1; a small shift on first load is accepted and documented.

### 5.3 Themes

- Default theme follows the OS (`prefers-color-scheme`); a theme toggle in the header switches light/dark and persists in `localStorage` (`animin-demo-theme`). The toggle is a plain `<button>` with `aria-pressed`.
- The theme switch itself is instantaneous (no transition on theme change — a theme fade would fight the library's own motion story and is explicitly not an Animin effect).
- The library's CSS-variable story is demonstrated, not just claimed: the accent token is a CSS variable, and the reduced-motion toggle (§6.5) is a CSS-variable-driven state change.

### 5.4 Chrome

- **Header (sticky, minimal):** wordmark `Animin` (Bricolage Grotesque, accent dot) · anchor links (Hero, Gallery, Scenes, Playground, Explainer, Proof) · size badge · hamburger menu (#125: a native `popover` holding the Theme, Reduce motion, and Debug toggles, each `aria-pressed`; the menu stays open after a toggle, Esc/outside/hamburger closes it). Height 64 px, backdrop blur, 1 px bottom border. On phones the anchor links collapse into a horizontal scroll row (six short links fit).
- **Size badge:** `core — <n> B gzipped` where `<n>` is injected at build time (§7.3). Same value in the hero and the header; the two are rendered from one injected constant, so they cannot disagree.
- **Copy buttons:** every config block and the install command has one (§6.4).
- **Footer:** one line: `Animin v0.1.0 — MIT · Built with Animin · <GitHub link>`. No newsletter, no tracking notice (there is no tracking).

### 5.5 Responsive behaviour (phone first — Samir reviews on his phone)

- Base layout is single-column; breakpoints at 720 px and 1100 px only. No other breakpoints — two is enough for a reading page.
- Hero stacks (copy above, card + image below) under 720 px; side-by-side above.
- Gallery: 1 / 2 / 3 columns at <720 / ≥720 / ≥1100 px.
- Playground: editor above preview under 720 px; side-by-side above.
- Scene frames keep 16:9 where the scene needs it (deck, explainer stage); the story images are 16:9 at all widths.
- Touch targets ≥ 44 px (all buttons, toggles, chapter markers). No hover-only information: every hover effect has a focus equivalent (library `focus` trigger), and every gallery card is fully operable by keyboard (button + toggle are native controls).
- Type uses `clamp()` everywhere (§5.2) — no fixed px sizes above the base scale. Horizontal scrolling is a bug: the page must not scroll sideways at 360 px width.
- **No horizontal overflow, ever (added #61).** At 360 px and 390 px, `document.documentElement.scrollWidth` equals the viewport width — verified in a real browser, not by inspection. The rule that makes it hold: every grid child carries `min-width: 0`. Grid items default to `min-width: auto`, so an intrinsically-wide child forces its track wider: measured before the fix, the hero image's intrinsic 1200 px width blew the single-column hero track to 1200 px and the page scrolled sideways (scrollWidth 1226 at 360 px). The rule applies to the children of `.hero-grid`, `.hero-scene`, `.playground-grid`, and `.cm-frame` — never a `width` on the image, which must stay fluid. **The gallery grid is the exception to the item-level rule (#81, follow-up to #71).** Its tracks are `minmax(0, 1fr)` at all three breakpoints, not bare `1fr`: a bare `1fr` track's minimum is the widest item's min-content, so the card slider rows (label 92 + range input 129 intrinsic + output 60) floored the single-column track at 331 px in a 312 px container — 5 px of headroom — and a "12000 ms" duration readout (69 px in Inter tabular-nums) pushed it to 339.8 px and the page to scrollWidth 364 at 360 px. The track-level `minmax(0, 1fr)` caps the track at the container (measured 312 px, cards 312 px, max card right 336 px); the range input (`min-width: 0`) and the clipped `.sample` absorb the squeeze. Verified in a real browser with real fonts loaded, including with the readout forced back to "12000 ms". **Animated image wrappers clip** (`overflow: hidden` on `.hero-image-wrap` and `.hero-scene-image-wrap`; `.story-chapter` already clips): a scaling drift must never paint outside its frame, whatever the viewport — see §3.1. **The clip sits on the image's box, not the figure's (#84):** the figcaption lives inside the same figure/card below the image, so a figure-level clip's boundary is below the caption and the 1.3× image painted over it (hero 12,716 px² at 360 px). Each ken-burns `<img>` is wrapped in a `.kb-clip` div (`overflow: hidden`, same rounded corners) that cuts the drift at the image's border box; the figure/card clip still holds the drift off the element below the figure. Scene A needs no wrapper — its figure holds no caption, so the figure clip already is the image box (measured 0 px²).
- The demo is tested at 390 × 844 (Samir's iPhone) as the primary viewport, then at 1280 × 800 desktop.
- The gallery panel engages at the existing 1100 px breakpoint (§3.2, #91): at ≥ 1100 px the gallery section is two columns (panel ~320 px + tiles); below 1100 px the bottom sheet + bottom bar govern the gallery. No third breakpoint is added. (Correction to the 2026-12-06 chat note, which said "~1024 px": the spec's two-breakpoint rule fixes the switch at 1100 px.)
- The fixed bottom bar must not hide content: the page carries bottom padding ≥ bar height + 16 px, and the last gallery tile must be fully visible above the bar at the bottom of the scroll. The sheet, when open, must not introduce horizontal overflow at 360 px.
- The gallery grid keeps its 1 / 2 / 3 columns at <720 / ≥720 / ≥1100 px; at ≥ 1100 px the three columns live in the right column beside the panel. The `minmax(0, 1fr)` track rule (#81) still governs the tiles grid, and every grid child carries `min-width: 0`.

## 6. Interactive elements

### 6.1 Preset gallery mechanics

- Tiles are rendered from `presets.json` (library §8.6, §14.2) at build time — the demo build script generates the gallery markup from the same data file, so a preset added to the library appears in the gallery with no demo edit. Each tile's sample element, config `<pre>`, and copy button are generated from the same record. The panel markup is generated once, not per tile.
- **The panel (one, shared).** One control panel for the whole gallery, rendered once. Control inventory, locked — the §6.1 per-card inventory from #60, moved unchanged:
  - **Sliders** (native `<input type="range">`, each with a visible value readout): duration, distance, stagger gap, delay. Each slider has exactly six stops (#97) — the continuous ranges are gone. The input is an index range (`min` 0, `max` 5, `step` 1), so the thumb snaps to a stop by construction and keyboard arrows move one stop per press; the shared state, readout, and shown code carry the stop's ms/px value, and `aria-valuetext` carries the formatted stop. Tick labels under each slider show all six stop values. Duration stops: **250, 500, 1000, 2000, 4000, 8000 ms** — milliseconds in tick labels and readouts, never seconds — defaulting to 4000 ms. Distance stops: **10, 25, 50, 75, 100, 200 px**, defaulting to 100 px. Stagger gap stops: **0, 40, 80, 160, 320, 400 ms**, defaulting to 320 ms. Delay stops: **0, 125, 250, 500, 1000, 2000 ms**, resting at 0. The defaults are applied on load (#134): the shared state, slider positions, readouts, bottom-bar readout ("4000 ms"), and shown configs all carry duration 4000 / distance 100 / gap 320 wherever the control applies, before any slider moves; the stop value applies to every tile it governs, unclamped (#94: the panel promises 8000, the tiles run 8000). The mobile sheet uses the same panel component, so the stops and tick labels apply there too, and the bottom-bar readout shows the stop value. A control that cannot change what a given tile does is still present in the panel (the panel is one shared surface — it is never per-tile disabled; the tile's shown config is what records non-applicability, per the sync rules below).
  - **Push buttons** (native `<button>`, `aria-pressed` for the active choice): easing (the seven built-ins); Mode Enter / Exit (#68); Direction Up / Down / Left / Right (#68). **Segmented groups (#98):** Direction and Mode are single segmented rows; Easing is a two-row segmented block with full names — row 1 Linear / Ease / Ease-in / Ease-out, row 2 Ease-in-out / Smooth / Overshoot. Each group is one visual unit under its label: buttons stick together with shared borders and no gaps, **10 px border radius only at the ends** (the outer ends of a single row; the four outer corners of the easing block), every interior corner square, and the pressed button keeps its active state. Presentation only — wiring and shared state are unchanged. Loop and Play stay standalone (a state switch and an action, not choices among options), and the bottom bar has no button groups to segment.
  - **Loop** (toggle, `aria-pressed`): on = every tile repeats; off = every tile plays once per Play press. **Loop owns repetition: in the gallery, no preset repeats on its own.** The gallery run config never carries `repeat`/`swing` from preset data — the panel's Loop state is the sole source of repetition. This retires any self-looping of the loop presets in the gallery (library preset data unchanged; `iterations` in library configs still works as documented — the demo simply does not use it for gallery runs). Loop is panel state, not config: the tile code never carries a `repeat` key; the panel displays the Loop state, which is the reason a run repeats. (Precision, #91 build: "no preset repeats on its own" means no *infinite* repetition — a finite preset count is the preset's shape, not repetition, so pulse keeps its designed 2 while float / spin / marquee / ken-burns are bounded to a single iteration with Loop off. Bounding pulse to 1 as well would flatten its character and contradict §3.2's applied panel defaults.)
  - **Swing + Repeat + Copy ID (#156):** Swing toggle sets `swing` on every run; Repeat 1/2/4 sets a finite total-plays count (Loop remains forever); each tile's **Copy ID** button copies the canonical effect-ID string (`stringifyEffect`) for its current resolved config, panel state included.
  - **Play** (button): visible only while Loop is off. Replays all 18 tiles at once, in tile order (DOM order, top-to-bottom, left-to-right) with a fixed 40 ms cascade between tile starts, so the replay reads as intentional rather than a flash. 40 ms is a feel judgement — a one-line change if Samir's eye disagrees.
- **Direction is panel state now (#86's per-card exception is retired).** Direction drives the seven direction-aware tiles and is ignored by the rest — and the panel never disables it: it is shared state, so Up/Down stay live in the panel even though the fade Exit direction left and page-turn tiles ignore them (their shown configs are unchanged for that key). Directional fade tile — Direction swaps the preset (Up → `directional fade`, Down → `directional fade`, Left → `directional fade`, Right → `directional fade`); the tile title stays "Directional fade" and its description follows the preset it is showing. Wipe tile — Direction sets the `direction` key (Up → `top`, Down → `bottom`, Left → `left`, Right → `right`); Mode flips in/out on the same tile. Slide-out and page-turn — Direction sets the `direction` key, Left / Right only. Shake (#115) — Direction sets the `direction` key, all four (Up → `top`, Down → `bottom`, Left → `left`, Right → `right`); Up/Down shake vertically. Bounce (#116) — same mapping, bounces toward the edge. Spin (#116) — Left / Right only (Right clockwise, Left anticlockwise); Up/Down ignored, shown config unchanged for that key. Every other tile's shown config is untouched by a Direction change.
- **Play / replay.** Play replays all tiles (cascade above). Clicking a tile replays just that tile. Play parses each tile's shown config fresh and runs exactly what it shows, plus `motionConfig()` (§6.5) and the Loop state. Replay cancels the running animation first (`interrupt: "cancel"` default). Tiles are independent: playing one never cancels another.
- **Code sync, one-way (panel → code).** The shown config `<pre>` per tile is the source of truth — Play parses it and runs exactly what it shows. Every panel change rewrites every tile's `<pre>` and its collapsed one-line preview (#99) immediately (compact JSON, as today), so the collapsed line never shows a stale config. The code is a live read-out, never a second editor: hand-editing the code is out of scope.
- **Shared control state (#86, moved into the panel).** Duration, distance, stagger gap, delay, easing, Mode, and now Direction are ONE state for the gallery: changing any of them in the panel writes the shared state, then re-renders all 18 tiles — shown code (and, for Direction, the direction key). Each tile keeps its own preset — syncing never changes what a tile animates, only how . A control that does not apply to a tile (disabled slider or button group in the old per-card sense) is skipped by the sync — that tile's shown config is untouched for that key. Duration is not clamped per tile (#94): the shared value is the applied value — the readout, the code, and the run all carry it. The shared state holds values, not per-tile defaults: duration/distance/gap start at the applied panel defaults (#134), every tile they apply to shows those values, and there is no per-tile "back to my default" — reload restores the panel defaults. The only key-removing cases are the existing ones — delay 0 and mode-at-natural — now applied to all tiles. There is no per-tile reset after sync (known limitation from #88, unchanged: a Reset control would be a follow-up).
- **At-rest identity.** With every control at its starting position, the shown config is `{ preset, ...defaults }` minus `repeat`/`swing` (Loop owns repetition — the tile code never carries it), with the applied panel defaults (#134) written over duration (every tile), distance, and gap where they apply, plus `mode` only when flipped from natural, `delay` only when above 0. Returning a slider to its default keeps that key — it is the state; delay returning to 0 and mode returning to natural remove theirs.
- **Auto-play on every change (#100).** The gallery animations play automatically on every panel change, sliders included. This explicitly reverses the locked #91 rule ("sliders never replay; push buttons replay immediately") — that rule is struck, not left to contradict this one. Sliders replay on **release** (the `change` event), not live during the drag: dragging updates the shown code and the value readout live (as before), and the motion replays when the thumb lifts — live replays mid-drag would fire dozens of runs and fight the user's thumb. Push-button taps (easing, Mode, Direction, Loop) replay immediately on tap, as push buttons did under #91. Every auto-play replays all 18 tiles with the same fixed 40 ms cascade as Play (tile 0 runs synchronously), and an in-flight run is cancelled first, then the new run starts (cancel-then-play — two runs never overlap on a tile). While Loop is on, a change restarts the loops with the new values (cancel + re-loop), so the new duration/easing is visible without touching Play. The same panel component serves the mobile sheet, so auto-play applies there too; Play inside the sheet still replays without closing it.
- **Every replay runs the shown values (#85).** Play, slider release, easing, mode, direction, and tile-click all replay the tile's CURRENT slider values (duration, distance, stagger gap, delay) and the current easing/mode/direction — the shown config is parsed fresh on every replay, so no path can run a stale default (code == run, #85/#94). While reduced motion is in force (§6.5) auto-play does not replay at all (#100: it never overrides reduced motion — Loop and Play stay disabled and the gallery notice explains why); the shown values still update — the notice, not a code change, is what explains the difference. Loop on repeats the shown config; the repetition itself is panel state, not config (see Loop above).
- **Defaults untouched.** The controls are demo-side overrides of the shown config. They never write to `presets.json`, the preset registry, or the library's shipped defaults. Gallery tiles only — the hero and the Act 5 player get no controls in this issue.
- **Early clicks (#59).** The panel buttons are ordinary `<button>`s, so the early-click buffer covers them exactly as it covers Play. A slider drag landing before wiring is not buffered (range inputs are not clicks); the window is sub-second and the slider's value persists visually, so the user nudges it — recorded as a limitation, not fixed here.
- **Touch + layout.** Every control meets the §5.5 touch rule (targets ≥ 44 px); the panel stacks vertically in its column and the page never overflows horizontally at 360 px.
- **Mobile (< 1100 px): bottom sheet + bottom bar.** The panel is not on the page. Instead:
  - A fixed bottom bar, always visible in the gallery section, with two controls: **Controls** (opens the sheet) and **Play** (replays all tiles, cascade as desktop; hidden while Loop is on, when the bar shows the looping state instead), plus a small readout of the current settings (duration, easing). Its background is `var(--dm-accent)` (#134) — the same light violet as the sample square — with `var(--dm-accent-ink)` text, buttons, and readout, so it distinctly stands out. Bar height ~56–64 px. The page carries bottom padding (≥ bar height + 16 px) so the last tile is never hidden behind the bar — scrolling to the bottom must leave the last tile fully visible above the bar.
  - The **bottom sheet** holds the full panel (same component, same shared state — one panel, two presentations). Half-height (~50–60 vh) so the top tiles stay visible above it. Opens from the bar's Controls button. Dismisses by swipe-down, scrim tap, or a Close button. Play inside the sheet replays without closing it, so the visitor can adjust, play, watch the visible tiles, and adjust again without reopening. The sheet opens showing the panel's current values (it is the same state, not a copy).
  - The sheet and bar are gallery-scoped: they appear with the gallery section and do not follow the visitor into the hero, scenes, playground, or explainer. (Implementation: rendered inside the gallery section; `position: fixed` bottom bar shown only while the gallery is in view — the build picks the mechanism, e.g. IntersectionObserver on the section.)
  - No left drawer: a drawer is a navigation pattern; this panel is form controls. The bottom sheet is the native pattern on iOS and Android for a control panel.
- **Reduced motion (§6.5).** While the motion toggle is on, Loop and Play (panel, sheet, and bar) render disabled, panel changes update the shown code without auto-playing (#100), and the gallery notice explains why. The motion toggle itself stays in the header menu (§5.4).
- **Early-click buffer (#59):** the buttons are server-rendered and clickable before `demo.js` wires them (a module script runs after parsing), so a click landing in that window was silently lost — zero pixel change, no error. An inline script in `demo/index.html` buffers such clicks on every `<button>` except copy buttons (clipboard writes need a user gesture, which a replayed click no longer carries); `drainEarlyClicks()` in `demo/src/early-clicks.ts`, called at the end of `main.ts` once every listener exists, replays each buffered click in order. A click is therefore either fully before wiring (queued, replayed once) or fully after it (handled live, never queued) — the wiring calls run synchronously in one task, so no click can land half-wired.

### 6.2 Playground

- Editor: a `<textarea>` prefilled with `{ "preset": "fade", "direction": "top", "duration": 600, "distance": 32 }`. "Run" validates with `animin.validate()` (library §9.3) and, if valid, runs the config on the preview element. If invalid, the error renders in the library §3.4 format — `AniminError: <field>: <problem>. <fix>.` — in a red-tinted error block (accent-free: `#B3261E` on light — 6.25:1 on paper, 5.63:1 on code bg, both AA, computed; `#FFB4A8` on dark — 10.41:1 on dark bg, 8.85:1 on dark code bg, both AA, computed) naming the field and the fix. The preview element does not move on an invalid run; the previous valid state stays visible.
- "Copy JSON" copies the editor contents as-is. "Copy attributes" copies the equivalent `data-animin-*` markup, generated by the same field mapping as library §10.2. Both use §6.4.
- A sequence-string card (library §10.4) sits with the preview: one `data-animin` string (`+` parallel, `|` series, parentheses, `dur:`/`del:`/`eas:`/`dir:`/`dst:` options, `ent`/`ext` flags) plus `data-animin-trigger="in-view" data-animin-once="true"`, wired by `scan()`; it runs when scrolled into view and ends visible.
- The preview element is a card with a headline (`Preview headline`) and a line of body text (`This is what your config does.`), so entrances, exits, emphasis, and loops are all legible on it. A "Reset preview" button restores the preview to its pre-animation state (`cancel()`).

### 6.3 Timeline player (Act 5)

- Controls: Play, Pause, Restart — wired to the `Timeline` object (library §9.2). Progress bar: the demo polls with `requestAnimationFrame` (demo-only code — the library never runs a ticker, library §9.4; the demo is allowed its own rAF for the player UI) and computes progress from **elapsed wall-clock time since play** (a `performance.now()` timestamp taken at play, accumulated across pauses) against `timeline.totalDuration`, updating a `<progress>`-style bar plus a `mm:ss / 1:00` readout. It does NOT read any single animation's `currentTime` — in a serial sequence that measures only the current step, not the timeline.
- Chapter markers: five buttons under the bar, labelled with the chapter names (§4.5). Clicking a marker seeks: `timeline.finish()` through all steps before the chapter, then `restart()` from the chapter's first step — the suffix is freshly built with its opening finished as the resting state, so `play()` would skip it; `restart()` replays it (library §9.2, #66). (The Timeline has no seek — finish-then-play is the locked mechanism, stated here so nobody invents a seek API in the demo.)
- Pause freezes at the current position; Play after a pause resumes from the pause point (finished chapters stay finished, #66); Restart cancels and plays from 0. When the timeline finishes, the Play button becomes "Replay".
- **Resting state (added #61).** The player builds the paused timeline and then finishes its starting-frame animations (Config node + caption 1 — §4.5), so the stage shows the opening frame before Play instead of a blank stage. Play on a fresh timeline restarts the opening via `Timeline.restart()` (library §9.2, #66), so the opening replays from the top; Play after a pause resumes instead. Seek and Restart rebuild through the same helper, so the rest state is re-applied on every rebuild.
- Keyboard: Space toggles play/pause when the player is focused; Left/Right arrows jump one chapter back/forward.
- **Demo timing module (#137).** All demo timing maths live in one pure module, `demo/src/timing.ts` — the single source for demo timing rules: `totalDuration(config)` (library §3.3 Rule L, mirroring the library's `totalDuration()` including preset defaults, Rule M mode-flip defaults, and the assemble one-child floor), `scheduledTotal(steps, mode, gap)` (the serial/parallel cursor), `degraded(config, mode)` (§12: `instant` → 0 ms + delay, `auto`/`opacity` → min(duration, 200 ms), repeat forced to 1; pure — the mode is passed in, the module never reads `matchMedia`), and `staggerOffset(index, gap)` (sequence-level stagger). The player computes its degraded total as `totalDuration(degraded(timeline, mode))`; the gallery's debug `expectedTiming` derives duration via `totalDuration`, the assemble stagger via `staggerOffset`, and the instant collapse via `degraded`. No second copy of these rules may exist in demo code. Shared test vectors (serial/parallel cursor, `at`, stagger, assemble spans, mode-flip 600/400 defaults, degradation per mode, delay preserved under `instant`, repeat forced to 1) are pinned in `test/demo-timing.test.ts` and must agree with the future library module (`src/timing.ts`, #138) — the demo cannot import library internals, so the vectors, not a shared file, keep the two modules from drifting. Zero behaviour change: totals, progress, and verify lines are byte-identical to the pre-module values (60,000 / 58,500 / 57,500 ms for the 60 s explainer).

### 6.4 Copy buttons

- One helper, `copyText(text, button)`, used everywhere. Primary path: `navigator.clipboard.writeText`. Fallback (non-secure contexts): a temporary `<textarea>` + `document.execCommand("copy")`. Feedback: the button label changes to `Copied ✓` for 1.5 s, then reverts; `aria-live="polite"` announces it. A failed copy shows `Copy failed — select and copy manually` (never silent).
- The install command (`npm install @samirdamle/animin`), every gallery config, every scene config, and both playground forms all copy with this helper — no second implementation.

### 6.5 Reduced-motion toggle

- A header-menu toggle (`aria-pressed`, label `Reduce motion`). Default state follows the OS (`matchMedia("(prefers-reduced-motion: reduce)")`); the toggle overrides it and persists in `localStorage` (`animin-demo-motion`).
- Semantics (locked, #85): when on, the demo passes `reducedMotion: "instant"` to every `animin()` / `sequence()` call it makes (library §12), and adds `data-motion="reduced"` to `<html>` so CSS-path gallery cards skip their animation and render their end state. When off, the demo passes `reducedMotion: "off"` — full motion at the chosen duration, on any OS. The old shape (off passed nothing, so the library default `auto` still capped duration at 200 ms on a reduced-motion OS) made the toggle a lie: off did not mean off, and a 2000 ms duration slider ran in 0 ms. The toggle affects the *next* run of each animation, not a running one (library §9.4 — the preference is read per run). The player's `effectiveTotal()` tracks the same reality: `instant` while on, the undegraded total while off.
- A gallery notice (`[data-motion-note]`, §3.2): visible exactly while reduced motion is in force, saying the animations run instantly and pointing at the header toggle — so the duration slider never silently promises what the run will not do.
- While reduced motion is in force, the gallery Loop toggle and Play button (panel, sheet, and bottom bar) render disabled, and panel changes do not auto-play (#100) — the run would degrade to instant, so the panel must not promise motion it cannot deliver. The gallery notice (§3.2) is what explains it.
- The Act 6 reduced-motion panel (§3.6) shows the same animation twice — toggle off vs on — so the degradation is inspectable without touching the header toggle. (It hardcodes `reducedMotion: "off"` / `"instant"` on its two squares, so the toggle change does not alter it.)

### 6.6 Debug mode (#125, #131)

- `?debug=true` enables debug on load; absent/`false`/any other value is off. The Debug toggle in the header menu (§5.4) rewrites the URL with `history.replaceState`, preserving other params and the hash, with no reload and no `localStorage` — the URL is the state, so a debug link is shareable.
- While debug is on, below each gallery tile's code snippet a debug block verifies the current config against the last run's live `Animation` objects, then renders that run as effective CSS. WAAPI generates no CSS code (computed `animation-name` reads `none`), so nothing fakes a stylesheet: first compact config → live ✓/✗ lines (duration, delay, easing on keyframes, iterations, direction, fill, keyframe stops/properties, inline `--an-*` vars, origin when configured, play state) read from `effect.getTiming()` / `effect.getKeyframes()` and the inline style, with expected values derived from the config and preset catalogue only — never the compiler's output, so a compiler or wiring defect shows as ✗, and a panel change that has not replayed yet does too. Then the effective-CSS rendering: `animation-*` longhands and `@keyframes` from the live timing/keyframes (name a labelled `waapi-live` placeholder — WAAPI animations are unnamed), curated `getComputedStyle` declarations (transition-*, opacity, transform, translate, rotate, scale, filter, clip-path, transform-origin/box, background, background-color, color, visibility, will-change), and inline `--an-*` vars. Assemble shows one verify+CSS section per child. Before the first run it reads `/* not run yet */`. Snapshot at run start, refreshed on finish/cancel; computed values are at that moment, not live-ticking. It updates on every run and panel change; while debug is off the blocks are hidden and behaviour is unchanged.

## 7. Tech + build

### 7.1 Directory layout [Decided]

```text
demo/
  index.html            # the page: six acts, content, chrome (no inline JS)
  src/
    main.ts             # entry: wires chrome, gallery, playground, player, scenes
    tokens.css          # design tokens (§5.1)
    styles.css          # layout + components; ZERO @keyframes rules (§2)
    chrome.ts           # header, theme toggle, motion toggle, size badge, copy helper
    gallery.ts          # renders cards from presets.json; play + per-card controls (§6.1)
    playground.ts       # editor, validate, run, copy JSON/attributes
    player.ts           # timeline player (§6.3)
    scenes/
      hero.ts           # Act 3 scene A timeline + wiring
      presentation.ts   # scene B (deck)
      explainer.ts      # scene C (Confusion Matrix)
      story.ts          # scene D (chapters, attribute surface)
      ui.ts             # scene F (micro-interactions)
  assets/               # reserved; v0.1 ships no local assets (story images are remote, §4.4)
```

`demo/src/scenes/` has no `explainer-60s.ts` — the Act 5 player lives in `player.ts` with its timeline data in `demo/src/scenes/explainer60.ts`. Naming is exact: scene modules are named for what they are, not numbered.

### 7.2 Build wiring [Decided]

- The demo consumes the library exactly as a user would: `demo/src/*.ts` imports `@samirdamle/animin` **by name**, resolved through the package's own exports map (self-reference — Node and esbuild both resolve it). The Pages/CI build therefore runs `pnpm build` (library → `dist/`) **before** `pnpm build:demo`. A demo that imports `../src/` directly is forbidden — it would hide packaging bugs from the very page meant to prove the package works.
- `scripts/build-demo.mjs` (esbuild): entry `demo/src/main.ts` → `_site/demo.js` (bundled + minified, ESM); entry `demo/src/styles.css` (+ `tokens.css` imported from it) → `_site/demo.css` (minified). `demo/index.html` is copied to `_site/index.html` with two build-time replacements (string substitution, no templating engine): `{{ANIMIN_SIZE}}` → the measured core gzipped bytes (§7.3) and `{{ANIMIN_VERSION}}` → the package version from `package.json`.
- `package.json` scripts (added by P1): `"build:demo": "pnpm build && node scripts/build-demo.mjs"`, `"demo:size": "node scripts/demo-size.mjs"`, `"dev:demo": "node scripts/build-demo.mjs --watch"` (esbuild watch + serve on localhost; the dev server serves `_site/` — same files as production, so dev and prod cannot drift).
- Gallery generation: `scripts/build-demo.mjs` reads `presets.json` (generated by the library build, library §14.2) and renders the gallery cards into `_site/index.html` at the `{{GALLERY}}` placeholder. If `presets.json` is missing or stale, the build fails — a gallery that silently renders nothing is worse than a failed build.

### 7.3 Size badge (injection, not hardcoding)

- `scripts/build-demo.mjs` runs `gzip -9 -c dist/animin.min.js | wc -c` (the library §13 measurement, verbatim) and injects the number into both badge locations via the `{{ANIMIN_SIZE}}` replacement (§7.2). The badge text is `core — <n> B gzipped`. The injected number is the same one `pnpm size` prints; the two are produced by the same measurement, so they cannot disagree. A stale badge is a bug (library §13 standing rule) — the badge is never typed by hand, so it cannot go stale.

### 7.4 The no-keyframes rule (enforced)

- CI runs `grep -rE '@keyframes[[:space:]]+[A-Za-z0-9_-]+[[:space:]]*[{]' demo/src/ _site/demo.css` and fails the build if it matches. The pattern matches an actual at-rule definition (name + opening brace on one line), not the bare word — a comment that merely names the rule must never trip the check (the naive bare-string grep failed PR #14's CI on the word inside a comment in `demo/src/styles.css`; fixed here by rephrasing the comment and hardening the pattern). The rule covers the demo's own stylesheets only — the library's *generated* `@keyframes` (emitted at runtime by the compiler, library §4.3) are the mechanism under test and are unaffected. The grep runs as a step in `ci.yml`, not as a separate workflow.

### 7.5 What ships in the demo bundle vs the library bundle

| Bundle | Contents | Budget (§10.2) |
|---|---|---|
| Library `dist/animin.min.js` | Core only (§13) | ≤ 24,576 B gzipped |
| Demo `_site/demo.js` | Demo wiring + the library (bundled from `dist/` by self-reference) + gallery/playground/player/scene code | ≤ 100 kB gzipped (proposal, §10.2) |
| Demo `_site/demo.css` | Tokens + layout + components | Included in the 100 kB demo figure (JS + CSS combined) |
| Fonts (Google Fonts, latin subsets, woff2) | Bricolage Grotesque 600, Inter 400/600 | ≤ 80 kB (proposal, §10.2) |
| Story images (remote, lazy) | 3 × picsum 1200×675 | ≤ 150 kB each; excluded from first-load budget |

No framework, no tracking script, no third-party JS of any kind. The only third-party requests on first load are the Google Fonts stylesheets + font files.

## 8. Deployment

### 8.1 Workflow [Decided] — split build + deploy jobs

File: `.github/workflows/pages.yml`. The split is the point — it is the Walkdown lesson (2026-12-01), stated here as a requirement, not a preference: **a single-job workflow (build + upload + deploy in one job) can never be re-run**, because re-running it re-executes the upload and leaves two `github-pages` artifacts, which the `deploy-pages` step refuses. Splitting the jobs means a failed deploy can be re-run on its own: the deploy job reuses the artifact the build job already uploaded. A single-job `pages.yml` is rejected at review, even if it works the first time.

```yaml
name: Deploy demo to GitHub Pages

on:
  push:
    branches: [main]        # release branch only — merges to develop do NOT deploy
  workflow_dispatch:        # manual re-deploy / recovery without a push

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false   # a deploy in flight is never cancelled by a newer push

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # Node + pnpm setup: reuse the exact steps from .github/workflows/ci.yml
      # (same Node 20, same pnpm version) — do not invent a second setup.
      - run: pnpm install --frozen-lockfile
      - run: pnpm build        # library -> dist/
      - run: pnpm build:demo   # demo -> _site/ (includes size injection, §7.3)
      - run: pnpm demo:size    # fails the build over the §10.2 budget
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/deploy-pages@v4
        id: deployment
```

- **Trigger: push to `main` only, plus `workflow_dispatch`.** No `develop` trigger, no PR trigger, no `pull_request` trigger — the demo deploys when `develop` merges into `main`, and only then. `workflow_dispatch` exists for recovery (re-deploy the same commit after a Pages outage) and for Samir's manual deploys.
- **Environment:** `github-pages` (the Pages environment, which allows `main` only — the deploy form must name `main` explicitly; the same constraint Walkdown hit).
- **Artifact:** one `github-pages` artifact, uploaded once by the build job from `_site/`. The deploy job never builds, uploads, or touches source — it only deploys.
- **Re-run behaviour (locked):** re-running the *deploy* job reuses the uploaded artifact. Re-running the *whole workflow* re-runs build (new artifact, replacing the old one — exactly one artifact exists at a time, because the upload step runs once per workflow run). This is what makes re-runs safe, and it is the reason for the split.

### 8.2 URL and verification

- **URL [Decided]: `https://samirdamle.github.io/animin/`** — the repo's Pages site root. The demo is the site for this repo.
- Verification after the first deploy: fetch the URL and check (a) HTTP 200, (b) the size badge shows a number, (c) the hero animates, (d) the gallery has 25 cards. This is a manual check by Samir's eye on the live URL (the deploy cannot be verified from jsdom). A deploy that returns 200 but renders a blank page is a failed deploy.
- The demo must work served from the `/animin/` subpath: all asset references are relative (`./demo.js`, `./demo.css`), never root-absolute (`/demo.js` would 404 under the subpath). CI checks this by grepping the built `_site/index.html` for `src="/` and `href="/` — any match fails the build.

## 9. Phase plan P1–P5

Each phase is one or more issues → branches → PRs to `develop` (SOP). A phase does not start until its entry criteria hold; it is not done until its exit criteria hold. P1 can start in parallel with library step 2; P2–P5 track the library steps.

| Phase | Work | Entry (must be true to start) | Exit (done looks like) | Depends on (library §18) |
|---|---|---|---|---|
| **P1 — Pages infra** | `pages.yml` (split jobs, §8.1), `scripts/build-demo.mjs` skeleton (builds an empty shell page to `_site/`), `pnpm build:demo` + `pnpm demo:size` scripts, subpath grep check | Scaffold merged (step 1, done) | A push to `main` deploys a shell page at the URL; re-running the deploy job works; `pnpm build:demo` passes in CI | Step 1 (done) |
| **P2 — Shell + styling system** | `tokens.css` + `styles.css` (all tokens §5.1, type scale §5.2, themes §5.3, chrome §5.4, responsive §5.5), header, footer, the six act shells with headings and copy (no motion yet — acts render statically), size-badge injection (§7.3) | Steps 2–5 merged (schema, compiler, primitives, composition) | The page reads correctly at 390 px and 1280 px with JS disabled for motion (static content legible); theme + motion toggles work; badge shows a real number | Steps 2–5 |
| **P3 — Gallery + playground** | Gallery generation from `presets.json` (§6.1), playground (§6.2), copy helper (§6.4), in/out toggles, error rendering | Steps 6–9 merged (triggers, SVG, reduced motion, presets) | All 22 cards play + copy; playground runs valid configs and shows §3.4 errors for invalid ones; attribute form matches the JS config | Steps 6–9 |
| **P4 — Use-case scenes** | Scenes A, B, C, D, F (§4.1–4.4, §4.6) — declarative where the scene calls for it (story uses attributes; hero/presentation use JS) | Step 10 merged (attribute + CSS surfaces) | Each scene replays, shows its config, and advances (deck) / triggers (in-view) as specified; story images verified loading | Step 10 |
| **P5 — Explainer + polish** | Act 5 player + 60 s timeline (§4.5), Act 6 proof panels, comparison table (measured), demo size report in CI, reduced-motion panel, final eye pass | Step 11 (demo page) is this phase; step 12 (docs + measurement) supplies the comparison numbers | The 60 s explainer plays end-to-end; the page meets the §10.2 budget; Samir's eye test passes on phone + desktop | Steps 11–12 |

**Phase discipline.** A phase that needs a library capability that has not landed yet waits — it does not hand-write the motion (§2). If a phase is blocked, the blocker is filed as a library issue, not worked around in the demo. The demo's `demo/` directory is never a place where library code is written by accident: `demo/src/` imports the library, it never re-implements it.

## 10. Testing + acceptance

### 10.1 What is pinned by tests (vitest + jsdom)

- **Demo helpers:** gallery generation (every `presets.json` record renders a card with the right name, family, config, and toggle visibility); playground validation mapping (an invalid config renders the §3.4 error string with field + fix; a valid config runs); the copy-attributes generator (config → `data-animin-*` markup matches the library §10.2 mapping field-for-field); player progress math (chapter boundaries from computed step durations; jump = finish-then-play, §6.3).
- **Resting states + one-caption rule (#61):** every caption fade Exit step in `CM_TIMELINE` and `EXPLAINER60_TIMELINE` carries `fill: "forwards"`; the explainer timeline has a fade Exit for caption 5 and the badge delay is 5500 (total still exactly 60,000 ms; degraded totals 57,500 / 58,500); the wire functions finish the starting-frame animations after building (CM: first 12 in schedule order — 3 grid draw-ins, 8 label directional fades, caption 1; Act 5: first 2 — Config node, caption 1), pinned by asserting `finish` was called on exactly those animations; the hero's shown config lists the parallel ken-burns animation.
- **Build checks in CI (not unit tests — build steps that fail the PR):** `pnpm build:demo` passes; the no-`@keyframes` grep (§7.4) finds nothing; the subpath grep (§8.2) finds no root-absolute asset references; `pnpm demo:size` passes (§10.2); the gallery renders 25 cards (the build fails if the count is not 25 — the count is asserted from `presets.json`, not hardcoded in the test).
- **Equivalence (demo-level, mirroring library §10.2):** every scene that exists in both spellings (story scene: attribute markup vs the same config as JSON) compiles to the identical keyframe set and name. A drift is a bug.

### 10.2 Performance budget for the demo page [Proposal]

The page that proves the smallest animation library must itself be light. Numbers are proposals with rationale — they are enforced by `pnpm demo:size` (build-time report) and CI, and raising them needs a spec amendment, never a quiet edit.

| Item | Budget | Rationale |
|---|---|---|
| Demo JS + CSS (`_site/demo.js` + `_site/demo.css`, gzipped) | ≤ **100 kB** | The demo wiring is a thin layer over a ≤ 24,576 B core; 100 kB leaves ample room for gallery/playground/player/scene code while keeping the page fast on a phone. |
| Fonts (woff2, latin subsets) | ≤ **80 kB** | Bricolage Grotesque 600 + Inter 400/600, latin only, measured 70,712 B (Bricolage 600 latin 22,456 B + Inter latin 48,256 B). Subsetting is required — full font files would blow the budget alone. |
| First-load transfer (gzipped, excluding lazy story images) | ≤ **250 kB** | Library + demo + CSS + fonts. At this size a 4G load stays near ~2 s; above it the demo's own weight contradicts its message. |
| Each story image | ≤ **150 kB** (1200 × 675) | Picsum serves compressed JPEGs at this size; lazy-loaded, so outside the first-load budget. |
| Total page weight incl. lazy images | No hard cap — but the build report prints it, and a PR that grows it by > 20% must carry a size note. | Images are content, not code; the discipline is visibility, not a cap. |

`pnpm demo:size` prints the JS+CSS figure, the font figure (measured from the built HTML's font links — fetched at build time, cached in CI), and the first-load total. Fonts are fetched at build time for measurement only; the page itself loads them from Google Fonts at runtime.

### 10.3 Acceptance — Samir's eye on the live demo

jsdom pins wiring, not paint — a green suite never means "it looks right". The following are explicitly **not** pinned by tests and are Samir's eye checks on the live URL after a deploy to `main`:

- Paint, smoothness, timing feel; whether each effect reads clearly at a glance.
- Whether the hero feels elegant on his phone (390 × 844) and on desktop (1280 × 800).
- SVG transform-origin rendering in the Confusion Matrix scene; whether `draw-in` reads as drawing, not wiping.
- The 60-second explainer: does it hold attention for 60 seconds? Do the captions land on the motion?
- The story scene: do the images and the slow `ken-burns` feel deliberate, or sleepy?
- The reduced-motion toggle: does the degraded page still read as intentional?

### 10.4 The §14.6 acceptance test (library spec)

An agent that has only read the docs must be able to generate a 60-second animated explainer that plays correctly the first time. The demo makes this test public and repeatable: the Act 5 timeline JSON is published on the page (view-config), and the test is run by hand before v0.1 ships by asking an agent to generate an equivalent timeline from the docs alone and playing it in the playground. If the agent needs a human to fix its output, the docs (or the schema) are wrong, not the agent — and the demo spec, not just the library spec, is where that failure is recorded.

## 11. Open questions

Strategy §10 questions first (each with a recommendation — none left bare), then new ones found while drafting.

- **Q1 — Accent + type: iris violet `#5B5BD6` + Bricolage Grotesque/Inter? [Proposal: yes — decided by computation, §5.1; title face amended from the original serif to Bricolage Grotesque by #62 (Samir, 2026-12-05).]** Iris passes AA on paper (5.13:1) and on white panels (5.37:1); the dark theme uses lightened `#8B8BF0` (5.94:1 on dark bg, 5.45:1 on dark panel). The coral fallback is rejected for text (3.31:1 — fails AA). Bricolage Grotesque + Inter via Google Fonts with system fallbacks. If Samir prefers coral anyway, it is restricted to large display text and non-text decoration, and the spec must be amended.
- **Q2 — URL at the Pages site root (`/animin/`)? [Proposal: yes — decided, §8.2.]** The demo is the site for this repo. Subpath-relative asset references are enforced by a CI grep.
- **Q3 — Explainer reuses real content (Confusion Matrix / Santorini story)? [Proposal: yes — decided, §4.3 + §4.4.]** The explainer scene is the Confusion Matrix (Samir's own content, the hardest SVG case); the story scene is a city-day narrative with picsum photos. A Santorini image story is held as the v0.2 story content, not v0.1 — the shape is proven in v0.1, the content can swap.
- **Q4 — Walkdown cross-over (a Walkdown deck animated by Animin)? [Proposal: yes, as the presentation scene — decided, §4.2.]** Animin-driven, Walkdown-inspired; Walkdown itself is not a dependency.
- **Q5 — PR preview deployments? [Proposal: no for v0.1 — decided, §2 + §8.1.]** Main-only deploys; revisit after launch. A preview would need a second Pages environment or a bot, both out of scope for v0.1.
- **Q6 — Story images: picsum with fixed IDs, or generated/curated photos? [Proposal: picsum, §4.4.]** Free, deterministic URLs, no generation cost, no licensing. The builder verifies each URL returns 200 and swaps IDs on failure; curated/generated photos are a v0.2 content swap, not a v0.1 blocker.
- **Q7 — Voiceover for the 60-second explainer? [Proposal: timed captions only in v0.1, §4.5.]** A voiceover track (recorded or TTS) is a content asset with its own pipeline; captions prove the timing model now and the track can replace them without changing the timeline. If Samir wants a voice, it is a separate content issue, not a demo-spec change.
- **Q8 — Performance budget (§10.2): 100 kB demo bundle / 250 kB first load — accept? [Proposal: yes.]** Rationale in the table. If the built demo cannot fit 100 kB, the answer is to cut demo code, not to raise the budget silently — raising it needs a spec amendment.
- **Q9 — Should the demo include an interactive "compare" (same scene with/without Animin)? [Proposal: no in v0.1.]** The Act 6 determinism panel (same config twice, in sync) already proves the point cheaply. A with/without toggle is a nice v0.2 addition if the page feels like it needs one more proof.
- **Q10 — Demo README: does `demo/` need its own README? [Proposal: yes, one short file.]** `demo/README.md`: how to run (`pnpm dev:demo`), how the build works, where the configs live, the no-keyframes rule. It is the first thing a contributor reads; the repo README links to it.

## 12. Build order — issues-ready steps

Each step is one issue → branch → code → PR to `develop` (SOP). Order matters: each step's tests must pass before the next starts. Steps D1–D8 map to phases P1–P5 (§9).

1. **D1 — Pages infra (P1).** `pages.yml` (split jobs, §8.1), `scripts/build-demo.mjs` skeleton, `pnpm build:demo` / `pnpm demo:size` scripts, subpath grep. Exit: a shell page deploys from `main`; re-running the deploy job works.
2. **D2 — Styling system (P2).** `tokens.css` + `styles.css`, themes, type scale, chrome (header, toggles, badge, footer), responsive shells for all six acts with final copy (no motion yet). Exit: page reads correctly at 390 px and 1280 px; badge shows a real number.
3. **D3 — Chrome wiring (P2).** `chrome.ts`: theme toggle (+ persistence), motion toggle (+ persistence), copy helper (§6.4), size-badge injection (§7.3). Exit: toggles work and persist; copy works with fallback.
4. **D4 — Gallery + playground (P3).** `gallery.ts` (generated from `presets.json`, §6.1), `playground.ts` (§6.2). Exit: 25 cards play + copy; playground runs valid configs and shows §3.4 errors.
5. **D5 — Scenes A, B, F (P4).** `scenes/hero.ts`, `scenes/presentation.ts`, `scenes/ui.ts` (§4.1, §4.2, §4.6). Exit: each scene replays, shows its config, deck advances by click/keys.
6. **D6 — Scenes C, D (P4).** `scenes/explainer.ts`, `scenes/story.ts` (§4.3, §4.4). Exit: matrix draws + assembles with captions in step; story images verified loading; attribute surface proven.
7. **D7 — Explainer player + proof (P5).** `player.ts` + `scenes/explainer60.ts` (§4.5, §6.3), Act 6 proof panels (§3.6), comparison table (measured). Exit: the 60 s explainer plays end-to-end; §14.6 test run by hand.
8. **D8 — Polish + launch (P5).** `demo/README.md` (Q10), `pnpm demo:size` enforcement in CI, full eye pass at 390 px and 1280 px, fix pass, merge `develop` → `main` (deploys the demo). Exit: live URL verified per §8.2; Samir's eye test passes.
