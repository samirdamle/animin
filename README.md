# Animin

> The most versatile, most powerful JS/CSS animation library — with the
> smallest gzipped footprint.

[![core size](https://img.shields.io/badge/core%20size-22778%20B%20gzipped-brightgreen)](docs/prd/spec.md#13-size-budget--harness)

Animin is a CSS-native animation library: the browser's own animation
machinery (CSS animations and transitions, the Web Animations API, custom
properties) does the moving, and a tiny JS core configures, composes, and
orchestrates it. One declarative, JSON-able config animates HTML elements,
SVG elements, and images — from JS, HTML attributes, CSS, or plain JSON,
so human authors and AI coding agents target the same vocabulary.

**v0.1.0 is published on npm.** It brings 17 presets, nine-point
directions, and a complete effect-ID string, all in a 22,778 B
gzipped core (budget 24,576 B; 1028 tests). Live demo: https://samirdamle.github.io/animin/ — see the
[product brief](docs/prd/product-brief.md) for the goal and the
[spec](docs/prd/spec.md) for the full API and the preset catalogue.

## Install

```sh
npm install @samirdamle/animin
```

ESM-only, zero runtime dependencies, Node ≥ 20 for development;
the library itself runs in any modern browser.

## Quick start — presets first

**Presets must be registered before use.** The core alone resolves no
preset names — including `assemble` (§15) — so `registerAllPresets()`
is part of every example below, not an optional extra. A bare
side-effect import of the presets entry does not survive bundling
(`sideEffects: false`, #171) — the explicit call does.

```ts
import { animin } from "@samirdamle/animin";
import { registerAllPresets } from "@samirdamle/animin/presets";
registerAllPresets();

animin(".hero-title", { preset: "fade", direction: "top" });
animin(".hero-title", { preset: "fade", direction: "top", mode: "exit" }); // the same preset, reversed (Rule M)
```

Need one preset only? Import it by name and the rest tree-shakes away
(a single-preset import measures 1,238 B gzipped on top of core):

```ts
import { animin } from "@samirdamle/animin";
import { fade } from "@samirdamle/animin/presets";

animin(".hero-title", { preset: "fade", direction: "top" });
```

The same config in markup — `scan()` wires it, no build step:

```html
<script type="module">
  import { scan } from "@samirdamle/animin";
  import { registerAllPresets } from "@samirdamle/animin/presets";
  registerAllPresets();
  scan();
</script>

<div data-animin="fade" data-animin-direction="top" data-animin-trigger="in-view">…</div>
<div class="an-fade">…</div>
```

`scan()` is explicit in bundled apps (the ESM build does not
auto-scan). Re-scanning is safe: already-wired elements are skipped.
For a custom (non-preset) animation in markup, the escape hatch is
`data-animin="custom"` with `data-animin-effects` holding a
JSON-encoded `PrimitiveConfig[]` — documented, but the JS API is the
recommended path for custom effects.

A whole sequence fits in one attribute too — `+` runs in parallel,
`|` in series, parentheses group, options ride along
(`dur:`/`del:`/`eas:`/`dir:`/`dst:`/`ang:`/`per:`/`dep:`/`sft:`, flags `ent`/`ext`):

```html
<div data-animin="(wipe dir:u dur:2s eas:s ent + zoom dur:4s) | fade ext dur:4s del:1s"></div>
```

## API

### `animin(target, config): Animation`

Plays one animation and returns the native Web Animations `Animation`
— `play()`, `pause()`, `reverse()`, `cancel()`, `finish()`,
`finished`. `target` is a selector, an element, an array, or a
`NodeList`. A config is `{ preset }`, `{ effects: [...] }`, or both:

```ts
import { animin } from "@samirdamle/animin";
import { registerAllPresets } from "@samirdamle/animin/presets";
registerAllPresets();

// A preset, with overrides — duration/easing always win over the preset's.
animin(".card", { preset: "fade", direction: "top", duration: 800, easing: "smooth" });

// A custom effect, no preset: translate + fade, from explicit stops.
animin(".card", {
  effects: [{ name: "translate", from: { y: 24 }, to: { y: 0 } }],
  duration: 600,
});

// A named origin: rotate a gauge needle from its base, not its centre.
animin(".needle", { preset: "rotate-in", origin: "50% 100%" });
```

Nine primitives (`opacity`, `translate`, `scale`, `rotate`, `filter`,
`clip-path`, `stroke-dashoffset`, `tilt`, `mask`), applied in the locked order
perspective → translate3d → rotateX → rotateY → rotate → scale
(`perspective()` only when `tilt` is used). Every preset works in both directions via
`mode: "enter" | "exit"` (Rule M): the duration default follows the
effective mode (enter 600 ms / exit 400 ms), and there are no mirrored
preset names. Direction-neutral presets (emphasis, loop, `assemble`) reject `mode` instead of ignoring it. `distance` tunes travel/amplitude where a preset has one — directional `fade` (24), `float` (10), `shake` (8, peak), `bounce` (12), and `assemble` (24, forwarded to each child); presets without travel (`ken-burns` pan and `marquee` are fixed/structural) reject it. `gradient-fade` is the stationary counterpart of
directional `fade`: a soft mask front travels through the element
(`direction` names travel — `"bottom"` reveals top → bottom;
`softness` 0–1, default 0.35) with no movement and no whole-element
opacity; Exit removes behind a front travelling the same direction.

Directions are nine-point (#155): `tl tc tr / ml mc mr / bl bc br`
(first letter vertical, second horizontal; `mc` = true centre).
`direction: "br"` travels diagonally toward bottom-right (Euclidean
distance); `origin: "br"` grows/rotates from the bottom-right corner
(default `mc`). In strings: `fade dir:br`, `zoom org:br`. Old words
(`top`/`bottom`/`left`/`right`) remain valid.
A mask can clip the element's own focus outline — on a focusable
masked element, draw the focus indicator on a parent. See [docs/presets.md](docs/presets.md) for the full
catalogue — 17 presets, each with its config, CSS-variable form, and
rendered result — or read it as data in
[`presets.json`](https://github.com/samirdamle/animin/blob/develop/presets.json).

### `sequence(steps, options?): Timeline`

Serial or parallel composition, with stagger, offsets, and a trigger.
`Timeline` has `play()`, `pause()`, `restart()`, `reverse()`, `cancel()`,
`finish()`, `finished`, and `totalDuration` (computed from the config,
Rule L):

Play resumes from the pause point — finished steps stay finished, the
in-flight step continues, later steps keep their schedule; `restart()`
replays the whole timeline from the top (spec §9.2, #66).

```ts
import { sequence } from "@samirdamle/animin";
import { registerAllPresets } from "@samirdamle/animin/presets";
registerAllPresets();

const tl = sequence(
  [
    { target: ".eyebrow", config: { preset: "fade", duration: 500 } },
    { target: ".headline", config: { preset: "fade", direction: "top" } },
    { target: ".subcopy", config: { preset: "fade", direction: "top", delay: 100 } },
  ],
  { mode: "serial" },
);
tl.play();
```

Stagger is sequence-level: it lives on the `sequence()` options (or on
a step's targets), not inside a step's config — a step config carrying
`stagger` fails validation (spec §3.3 Rule K, §5.2).

`at` places a step at an absolute offset from the sequence start —
but in a **serial** sequence a step never starts before the previous
step finishes: an `at` earlier than the running cursor is clamped to
it, so serial steps never overlap. Steps that must overlap — a chapter
image treatment running under its text reveals, for instance — need
a **parallel** sequence with an explicit `at` on every step. The
acceptance explainer (`docs/acceptance/explainer.html`) is built
exactly that way.

### `coverflow(container, options): CoverflowHandle`

3D perspective card layout (spec §9.6): the active card faces you
flat, side cards turn away in depth. The host owns state and input —
buttons, keys, clicks — and calls `coverflow()` on every change; the
helper adds no listeners and is not a carousel component. Cards are
the container's element children in DOM order, stacked/centred by
your CSS:

```ts
import { coverflow } from "@samirdamle/animin";

coverflow(stage, { active: 3 }); // defaults: angle 45, perspective 1000,
// spacing 0.55, depth 140, scale 0.88, opacity 0.72, visible 3,
// duration 600, easing "smooth"
```

Re-calling with a new `active` animates from the cards' current
positions, even mid-flight. Out-of-range `active` clamps with a
warning; invalid options throw with field/expected/fix. Under
`prefers-reduced-motion` the layout is flat and static, centre
emphasised by opacity/scale only.

The `page-turn` preset is the single-element companion: hinged at the
left edge by default (`direction: "right"` for the right hinge),
`mode: "exit"` turns it away (rotateY 0 → ∓90, fading in the last
third), with `angle` / `perspective` / `depth` parameters and an
explicit `origin` overriding the hinge. Declaratively:
`data-animin="page-turn" data-animin-direction="right"`, or in a
sequence string: `page-turn dir:l ang:90 dur:800ms`.

`shake` follows its `direction` too: `left` (default) / `right`
shake horizontally, `top` / `bottom` vertically — e.g.
`{ preset: "shake", direction: "top" }`, declaratively
`data-animin="shake" data-animin-direction="top"`, or `shake dir:u`
in a sequence string. `bounce` bounces toward its `direction`
(`top` default, or `bottom` / `left` / `right`), and `spin` reads
`direction: "right"` (default) as clockwise and `"left"` as
anticlockwise — e.g. `{ preset: "spin", direction: "left" }` or
`spin dir:l`.

### Effect-ID string

One string identifies a fully configured effect. Every option has a
three-letter code; omitted options take the preset's smart defaults.

```js
animin(el, "zoom dur:2000 scl:0.5 org:br eas:s");
parseEffect("fade ext dir:br dst:40 rpt:3 swg");
stringifyEffect({ preset: "zoom", duration: 2000, scale: 0.5, origin: "br" });
// "zoom dur:2000 org:br scl:0.5" — canonical: fixed order, defaults omitted
```

Codes: `dur del eas org dir dst scl blr gap sft ang per dep rpt swg
fil int rdm trg once thr rev ent out`. `rpt:` is total plays
(`rpt:inf` = forever); `swg` swings back instead of jump-restarting.
The same string works in `data-animin="..."`, sequences included
(`"fade | zoom + blur"`). Strict errors with did-you-mean; triggers
parse but are excluded from the canonical ID. Custom effects stay JSON.

### Triggers

A config with a trigger does not play immediately — `load` plays at
once, `manual` only when the caller starts it:

| Trigger | Fires when |
|---|---|
| `load` | At once (the default) |
| `manual` | Never on its own — the caller plays the returned animation |
| `in-view` | The element enters view (threshold 0.2, `once: true` by default; `once: false` replays on entry and resets to `from` on exit) |
| `hover` / `focus` | On enter/focus, reversing on leave/blur by default |
| `click` | On click (re-fire restarts) |
| `event` | On a DOM event named by `name`, with `event.detail.animin` merged as validated per-run overrides |

```ts
animin(".card", { preset: "fade", direction: "top", trigger: { type: "in-view" } });
animin(".card", { preset: "fade", direction: "top", trigger: { type: "hover" } });
```

### Reduced motion

Honoured, not just validated. `prefers-reduced-motion` is read per
animation run, so a mid-session OS toggle applies to the next run:

| `reducedMotion` | Behaviour when the user prefers reduced motion |
|---|---|
| `auto` (default) / `opacity` | Drop all primitives except `opacity`; force `duration = min(duration, 200)`; force `repeat = 1`, `swing = false` |
| `instant` | Jump to the end state immediately — no animation at all |
| `off` | Ignore the preference entirely (discouraged — only for motion that *is* the content) |

The compiler — not each preset — applies the degradation, so a custom
effect and a built-in preset degrade identically. The declarative path
ships the degraded form under
`@media (prefers-reduced-motion: reduce)`.

### SVG

SVG targets get fill-box + centred origin by default (`origin` overrides
it), `draw-in` measures the path with `getTotalLength()` at play time,
and `assemble` expands a container into a parallel `directional fade` stagger
over its element children:

```ts
animin("#diagram path", { preset: "draw-in", duration: 1200 });
animin("#takeaways", { preset: "assemble" });
```

### Validation and errors

`validate()` never throws — it returns `{ valid, errors }`, and every
error names the field, what was expected, and the fix (with a
did-you-mean for mistyped preset names). `totalDuration()` computes a
config's or sequence's duration without playing it:

```ts
import { validate, totalDuration, AniminError } from "@samirdamle/animin";

const result = validate({ preset: "fade", direction: "top", duration: 800 });
// { valid: true, errors: [] }

const bad = validate({ preset: "fadee" });
// { valid: false, errors: [AniminError: preset: ... Did you mean "fade"?] }

totalDuration({ steps: [{ config: { preset: "fade", direction: "top" } }, { config: { preset: "fade", mode: "exit" } }] });
// 1000
```

A config's timing and parameters are checked against the JSON Schema
([`schema/animin.schema.json`](schema/animin.schema.json), generated
from the TypeScript types — the schema and the types can never drift).
`animin()` itself throws the same `AniminError` objects `validate()`
returns, so check-then-run works in a loop.

### Easing

Built-ins: `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`,
`smooth` (the default — `cubic-bezier(0.22, 1, 0.36, 1)`),
`overshoot`. Raw `cubic-bezier(...)` / `steps(...)` values pass
through, and `registerEasing()` adds names of your own.

## Known limitations

Honest gaps, not hidden ones — each awaits a ruling, and the docs
describe the current behaviour as it is:

- **`totalDuration()` does not reflect reduced-motion degradation, preset default repeat/durations, or an `assemble` step's children.** A 5 s timeline under `auto`
  reduced motion finishes in ≤ 200 ms per step, and `pulse ×2` /
  `float ∞` count as their configured durations. An `assemble` step
  counts as its one-child floor (600 ms) — the children are only known
  at runtime; the Timeline's `totalDuration` counts the expansion
  instead. The validator is pure and never reads `matchMedia` (or the
  DOM); the demo player computes degraded progress at runtime instead.

## Comparison — measured, not claimed

Same day, same method (esbuild bundle + minify, `gzip -9`), core entry
only, from the published npm tarball. Measured 2026-12-04 with
`scripts/compare.mjs` (`pnpm compare:check` fails CI if the table goes
stale). Full per-row notes — including what each "core entry" is — live
in [`docs/comparison.json`](docs/comparison.json).

| Library | Version | Core file measured | Minified (bytes) | Gzipped (bytes) | Measured on | Method |
|---|---|---|---|---|---|---|
| `@samirdamle/animin` | 0.1.0 | `dist/animin.min.js` | 65768 | 22778 | 2026-12-27 | minify + gzip -9, core entry only |
| GSAP | 3.15.1 | `index.js` | 71451 | 27815 | 2026-12-04 | same method, from the published npm tarball |
| Motion | 15.0.1 | `dist/es/index.mjs` | 203236 | 72604 | 2026-12-04 | same method, from the published npm tarball |
| Anime.js | 5.0.0 | `./dist/modules/index.js` | 136426 | 47973 | 2026-12-04 | same method, from the published npm tarball |

GSAP's entry is the standard core + CSSPlugin bundle (plugins such as
ScrollTrigger are separate files, not included). Motion's entry
re-exports `framer-motion/dom` — the DOM engine, no React (verified:
no `react` string in the bundle; the `./mini` reduced build is not the
core entry). Anime.js v5's main entry aggregates all built-in modules
(timeline, draggable, scroll observer, text, svg, spring); v5 ships no
smaller core entry.

## Size

The core is the whole point, so it is measured, not claimed:

- **Core: 22,778 bytes gzipped** (minified 65,768 bytes), measured 2026-12-27
  with `pnpm size` — the harness's real number, not a target.
- **Budget: core ≤ 24,576 bytes gzipped** (spec §13; extended 2026-12-12 for the mask primitive, #146). The harness fails
  the build over budget; raising the budget is a spec change, never a
  quiet edit.
- Measured exactly as the spec defines it: esbuild bundle + minify,
  then `gzip -9`. The preset catalogue is counted separately and
  tree-shaken — importing one preset measures 1,238 B gzipped on top
  of core (probe-measured, `pnpm probe:presets`).

The size figure on this page is refreshed from `pnpm size` after every
update — a stale size figure is a bug.

## Development

```sh
pnpm install      # install dependencies
pnpm build        # regenerate schema + bundle + type declarations into dist/
pnpm test         # vitest
pnpm size         # rebuild + report the gzipped core size (fails over budget)
pnpm schema       # regenerate schema/animin.schema.json from src/types.ts
pnpm schema:check # fail if the checked-in schema is stale (CI runs this)
pnpm compare      # re-measure the comparison table (docs/comparison.json)
pnpm compare:check # fail if the comparison table is stale (CI runs this)
pnpm build:demo   # build the library + the demo page into _site/
pnpm smoke:demo   # load the built demo in jsdom, fail on a load-time throw
```

Requires Node ≥ 20 and pnpm 10 (pinned via `packageManager`).

## Licence

MIT — see [LICENSE](LICENSE).
