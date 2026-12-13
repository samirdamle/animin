# Animin — Product Brief

- **Status:** Draft for review — v0.1 strategy; §14 settled 2026-12-03 (Q1–Q6 decided, Q7–Q8 open)
- **Date:** 2026-12-03
- **Owner:** Samir Damle
- **Author:** Neo (with Samir)
- **Repo:** `samirdamle/animin` (public, MIT, default branch `main`)
- **Tracking:** Issue [#1](https://github.com/samirdamle/animin/issues/1) (product brief)
- **npm:** `@samirdamle/animin` (decided 2026-12-03 — scoped, not unscoped `animin`)

## 1. One-line pitch

> The most versatile, most powerful animation library on the web —
> **and the smallest.** One tiny library that makes any HTML, SVG,
> or image element move beautifully, configured in plain JS or
> plain CSS, with the browser itself doing the heavy lifting.

Animin is not a tween engine with a CSS export. It is a
**CSS-native animation library**: the browser's own animation
machinery (CSS animations and transitions, the Web Animations
API, custom properties) does the work, and a tiny JS core
configures, composes, and orchestrates it.

## 2. The goal

Samir's goal, in his words, elaborated:

- **Most versatile.** Any animation a developer can imagine for
  a webpage — entrances, exits, emphasis, transitions, loops,
  staggers, sequences, scroll-driven reveals, SVG diagram builds,
  image treatments — expressible from one small set of
  composable primitives, not a closed catalogue of presets.
- **Most powerful.** Full control over timing, easing, stagger,
  sequencing, triggers, and per-parameter tuning — the control
  developers today only get from heavyweight JS tween engines.
- **Smallest footprint, gzipped.** The smallest library in its
  class, by measured gzipped bytes, not by claim. Size is a
  feature, enforced like a test: every byte must justify itself.
- **First and strongest option.** When a developer — or an AI
  coding agent — needs animation for a webpage, a slideshow, an
  explainer, or an animated story, Animin is the default reach:
  the obvious choice because it is simultaneously the most
  capable and the lightest thing that does the job.
- **Open to everyone.** Published on npm under the MIT licence,
  free for anyone in the world to use, with no account, no
  build-step requirement, and no framework lock-in.

The tension in that goal is the design constraint, and it is
deliberate: versatility and power usually cost bytes, and small
usually costs capability. Animin earns all three the same way —
by refusing to re-implement what the browser already does for
free (§7).

## 3. The problem

Animation on the web today forces a bad trade:

- **Heavyweight JS tween engines** (the GSAP class) are powerful
  and versatile, but they ship their own ticker, easing library,
  interpolation, and plugin system — tens of kilobytes that the
  page pays for on every load, even for a fade-in.
- **CSS-only / class libraries** (the Animate.css class) are
  small, but they are a fixed menu: pick a named effect, accept
  its timing. No composition, no parameters, no sequencing, no
  triggers beyond adding a class.
- **Hand-rolled animation** — inline `@keyframes`, Tailwind
  `animate-*` utilities, one-off Web Animations API calls — is
  inconsistent by construction. Every page invents its own
  timing scale, its own easing, its own reveal pattern, and the
  result is a site that moves in five different voices.
- **AI agents make it worse, not better.** Asked to "make this
  explainer animated", an agent today emits brittle inline
  keyframes, duplicated CSS, and magic numbers — because there
  is no small, declarative, JSON-shaped animation vocabulary
  for it to target. The output works once and cannot be tuned,
  reused, or reasoned about.

The gap is a library that is **declarative like CSS, powerful
like a tween engine, and small like a utility** — and that an AI
agent can generate as reliably as a human can write.

## 4. Principles

These are the tests every later decision is judged against.
If a feature breaks one, it does not ship in v0.1.

1. **The browser is the engine.** CSS animations and
   transitions, the Web Animations API, and custom properties
   do the moving. JS configures, composes, and orchestrates —
   it never runs a per-frame ticker for work the compositor
   already does, and never re-implements easing or
   interpolation the platform provides.
2. **Smallest footprint is a feature.** The gzipped size of
   the core is published, measured on every change, and
   treated as a regression when it grows without a decision
   behind it (§10). A feature that costs bytes must earn them.
3. **Declarative first.** An animation is data, not imperative
   code: a JSON-able config that means the same thing whether
   it arrives from JS, from HTML attributes, or from an AI
   agent. The same config always produces the same motion.
4. **Versatility comes from composition, not a preset zoo.**
   A small set of primitives (move, fade, scale, rotate,
   blur, clip, …) plus composition (sequence, parallel,
   stagger) covers the space. Presets are thin recipes on
   top of the primitives — never the only way to get an effect.
5. **Parameters live in CSS variables.** Duration, delay,
   distance, easing, and every tunable are CSS custom
   properties wherever possible, so an animation can be
   retuned, themed, or overridden in plain CSS without
   touching JS — and so the cascade, not a JS object, is
   the source of truth at rest.
6. **Zero dependencies, tree-shakeable, typed.** ESM, types
   included, side-effect-free modules: an app that uses one
   effect ships one effect's code. No framework lock-in.
7. **AI-agent native.** Deterministic output, a machine-readable
   preset catalogue and JSON schema, and errors that name the
   fix. If an agent cannot generate a valid Animin config
   from the docs alone, that is a docs bug (§12).
8. **One API for HTML, SVG, and images.** The same config
   animates a `<div>`, an SVG `<path>`, or an `<img>` — no
   special cases, no second API. SVG specifics (transform
   origin, `transform-box`) are handled by the library, not
   pushed onto the author.
9. **Motion respects the user.** `prefers-reduced-motion`
   is first-class, not a footnote: reduced motion degrades to
   a simpler, still-intentional presentation (§9).

## 5. Terminology

| Term | Meaning |
| ---- | ------- |
| **Target** | The element being animated — an HTML element, an SVG element, or an image. |
| **Effect** | One primitive motion applied to a target (e.g. fade, move, scale, blur, clip-path reveal). An effect has parameters and an easing. |
| **Preset** | A named recipe: one effect, or a small composition, with chosen parameters — e.g. `directional fade`, `ken-burns`, `draw-in`. Presets are data, not code. |
| **Sequence / Timeline** | An ordered composition of animations: steps that run one after another, in parallel, or staggered across many targets. |
| **Trigger** | What starts an animation: on load, on entering the viewport, on hover / focus / click, on a custom event, or on demand from JS. |
| **Parameter** | A tunable of an effect or a composition — duration, delay, distance, easing, stagger gap — exposed as a CSS variable and as a config field. |
| **Config** | The declarative, JSON-able description of an animation, a preset use, or a whole sequence. The single source of truth an author — human or agent — writes. |

## 6. What it animates

- **HTML elements** — the ordinary case: heroes, cards, headings,
  buttons, panels, whole sections.
- **SVG elements** — diagrams, icons, charts, illustrations:
  paths that draw themselves in, groups that assemble, labels
  that reveal in step with a narration. (This is the explainer
  case, and the hardest one: SVG transform origin and
  `transform-box` handling must be correct inside the library.)
- **Images** — `<img>` / `<picture>` and CSS-background images:
  Ken Burns drifts, crossfades, clip reveals, parallax-adjacent
  treatments.

One API across all three. If a capability works for a `<div>`
but not for an SVG `<path>`, that is a bug, not a limitation
to document.

## 7. The engine model (approved 2026-12-03 as the v0.1 core)

The core engine, as approved — the spec locks down the exact
names, types, and defaults.

- **Compile, don't tick.** JS compiles a config into native
  animation work: CSS custom properties on the target, a
  generated `@keyframes` rule or a WAAPI call where CSS cannot
  express it, and a class or animation object to start it.
  After compilation the browser owns the motion; JS steps
  aside until the next trigger.
- **Three layers.**
  1. **Primitives** — the effects: opacity, transform
     (translate / scale / rotate), filter (blur, brightness),
     clip-path, and SVG-friendly variants. Each primitive is
     one small, parameterised unit.
  2. **Composition** — sequence, parallel, and stagger, plus
     per-step timing overrides. A sequence is itself a value
     that can be named, reused, and nested.
  3. **Triggers** — load, in-view (IntersectionObserver),
     hover / focus / click, custom events, and imperative
     `play()` from JS. Triggers are declarative in the config,
     not wiring the author writes by hand.
- **CSS variables as the parameter channel.** A config like
  `{ effect: 'directional fade', duration: 600, distance: 24 }` compiles
  to `--animin-duration: 600ms; --animin-distance: 24px` (naming
  TBD in the spec) on the target, so the same animation can be
  retuned from a stylesheet, a theme, or a media query.
- **WAAPI where CSS cannot go.** Anything needing runtime
  values, interruption / reversal mid-flight, or playback
  control uses the Web Animations API — the same engine the
  browser uses for CSS animations, so there is still no
  JS ticker and no second motion model.

## 8. Authoring surfaces (proposed)

One config schema, three ways to write it — all equivalent,
all producing the same motion:

1. **JS API** — `animin(target, config)` for one animation,
   `animin.sequence([...])` / a timeline builder for
   compositions. The primary surface for app code and for
   frameworks to wrap.
2. **HTML attributes / classes** — `data-animin` attributes
   (naming TBD) and preset classes for the no-build, no-JS
   case: a static page gets animation by adding attributes,
   and a slideshow deck by annotating its screens.
3. **CSS** — preset classes and custom properties directly:
   the escape hatch for authors who live in stylesheets,
   and the layer themes override.
4. **JSON config** — the same schema as a plain JSON document:
   the surface AI coding agents target when they generate an
   animated explainer or story (§12). A timeline JSON plus a
   set of targets is a complete, playable animation.

Which surface is "the" API is a spec decision; the constraint
is that they must not drift into three dialects. One schema,
three spellings.

## 9. v0.1 scope

**In (decided 2026-12-03 — core and v0.1 effect set approved by Samir):**

- Core engine: config schema + validation, compiler (config →
  CSS custom properties / generated `@keyframes` / WAAPI),
  playback + orchestration (play / pause / reverse / cancel /
  finish; sequence serial + parallel; stagger), triggers, easing
  registry, target resolution + SVG normalisation, reduced-motion
  handling, preset registry (recipes as data). No per-effect code
  in the core, no physics solver, no scroll-scrub, no framework
  bindings, no GUI.
- Primitives (the seven atoms everything is built from): opacity,
  translate, scale, rotate, filter (blur / brightness), clip-path
  (wipe / reveal), stroke-dashoffset (SVG draw).
- Composition: sequence, parallel, stagger across targets.
- Triggers: on load, in-view, hover / focus / click, imperative.
- Easing: a small curated set (CSS easings plus a few
  signature curves), named and reusable.
- Presets — the v0.1 catalogue (26 named recipes over the
  primitives): **enter** — fade, directional fade, directional fade, directional fade,
  directional fade, zoom, blur, wipe; **exit** — fade Exit,
  fade Exit direction top, fade Exit direction left distance 64 (left / right), zoom Exit, blur Exit,
  wipe Exit; **emphasis** — pulse, shake, bounce, wiggle,
  heartbeat; **loop** — float, spin, marquee, ken-burns;
  **SVG** — draw-in, assemble (staggered reveal of a group's
  children).
- `prefers-reduced-motion`: animations degrade to opacity-only
  or instant states, by default and by configuration.
- Packaging: ESM-only, TypeScript types, zero dependencies,
  tree-shakeable; a demo page that shows every primitive,
  preset, and trigger live.

**Out of v0.1 (later, if earned):**

- Scroll-linked scrubbing (scroll-driven animations) — **deferred
  to v0.2 (decided 2026-12-03)**. Powerful, but the hardest
  thing to keep tiny, and a second motion model; v0.1 proves
  the core + presets + AI-agent ergonomics first.
- A spring / physics solver.
- Framework bindings (React, Vue, Svelte wrappers) — the core
  must be framework-free; wrappers are a separate package.
- A GUI timeline editor.
- A Lottie-style file format or player.
- SVG *attribute* animation beyond what CSS can express
  (e.g. `d` path morphing) — revisit if the CSS story improves.

**Non-goals, ever:** a video editor or renderer; a game engine;
a kitchen-sink replacement for a full tween engine's plugin
ecosystem on day one. Animin wins by being the smallest thing
that is still the most capable — not by matching every feature
of libraries ten times its size.

## 10. Size: the hard budget

- **Size is measured, not claimed.** The gzipped size of the
  core — and of each preset / module — is published in the
  README, the docs, and the demo, and refreshed after every
  update. A stale size figure is a bug. (Standing rule, as
  with nano-charts.)
- **Budget (decided 2026-12-03; raised to 10 kB 2026-12-03; raised to 15 kB 2026-12-03; extended to 19 kB 2026-12-08 for 3D perspective; extended to 20 kB 2026-12-12 for the mask primitive, #146):** core ≤ **20 kB gzipped** (20,480 bytes — step 5 measured 9,460 B, 92% of the 10 kB budget),
  with presets and composition modules counted separately
  and tree-shaken — so an app using one preset ships core +
  that preset, not the catalogue. The spec records the budget
  and the harness that enforces it in CI.
- **Honest comparison.** The spec carries a measured table of
  gzipped core sizes against the libraries developers
  actually compare against, measured the same way, on the
  same day. No numbers in this brief are that table — claims
  without measurements are marketing, and the "smallest"
  claim is the one this library will be judged on.

## 11. Distribution and publishing

- **npm, MIT licence** (`@samirdamle/animin`, decided
  2026-12-03), free for anyone in the world to use.
- ESM-only for v0.1 (decided 2026-12-03 — CJS only if users
  ask for it). TypeScript types shipped in the package. Zero
  runtime dependencies.
- Tree-shaking by construction: importing one effect must not
  pull in the preset catalogue or the timeline builder.
- Versioned with semver; changelog kept with the release.
- CDN availability via jsDelivr / unpkg for the no-build case
  (the HTML-attributes surface in §8 depends on it).
- A demo / playground page, deployed like the other projects'
  demos, where every primitive and preset can be seen and
  its config copied.

## 12. AI-agent ergonomics — a differentiator, not an afterthought

Animated explainers and stories are increasingly *generated*,
not hand-authored — by AI coding agents working from a script
or a storyboard. Animin is designed to be the library those
agents target:

- **A JSON schema for configs** — published in the repo, so an
  agent can validate what it generates before it runs.
- **A preset catalogue as data** — every preset documented with
  its parameters, defaults, and a visual example, in a form an
  agent can read without rendering the page.
- **Deterministic output** — the same config always produces the
  same motion; no hidden state, no time-of-day dependence, no
  "works on my machine" animation.
- **Errors that name the fix** — an invalid config reports
  which field, what it expected, and the closest valid value.
- **Docs written for agents and humans** — each primitive and
  preset shows its config, its CSS-variable form, and its
  rendered result side by side, so either reader can go from
  intent to motion in one step.

The test: an agent that has only read the docs must be able to
generate a 60-second animated explainer — a sequence of SVG
diagram builds, image treatments, and text reveals, timed to a
voiceover — that plays correctly the first time.

## 13. Success criteria

- **Size:** the smallest measured gzipped core in its class,
  with the comparison table to prove it (§10).
- **Versatility:** a demo gallery that covers the real cases —
  a webpage hero, a slideshow build, an explainer sequence
  (SVG diagram + captions), an image-led story — each built
  from the same primitives, with configs an author can copy.
- **Power:** every effect in the gallery is parameterised and
  sequenced; nothing in the gallery is a one-off hack that
  the library itself could not express.
- **Developer experience:** install to first animation in
  under five minutes, from the README alone; a config an
  author writes once works for HTML, SVG, and images.
- **Adoption:** npm downloads and GitHub stars are lagging
  signals; the leading signal is use — including dogfooding
  inside Samir's own projects (e.g. Walkdown's transitions,
  if and when it earns the place; not a commitment now).
- **Agent experience:** the §12 test passes — a docs-only
  agent generates a correct 60-second explainer sequence.

## 14. Open questions (for Samir)

**Decided 2026-12-03** ("Defaults except 2 and 6"):

1. **Size budget — decided:** core ≤ **20 kB gzipped** (20,480 bytes; extended 2026-12-12 from 19 kB for the mask primitive, #146, see §10) (§10).
2. **Package name — decided:** scoped `@samirdamle/animin`
   (not unscoped `animin`, despite the registry returning 404).
3. **Branch flow — decided:** merge this PR (#2) to `main`,
   then create `develop` from it; from then on PRs → `develop`,
   `main` is the release branch — the usual flow.
4. **Scroll-linked scrubbing — decided:** deferred to v0.2.
5. **CJS build — decided:** ESM-only for v0.1; CJS only if
   users ask.
6. **Effects taxonomy — decided:** the core engine and the v0.1
   preset catalogue in §9, as elaborated and approved by Samir:
   nine primitives (opacity, translate, scale, rotate, filter,
   clip-path, stroke-dashoffset, tilt, mask); 17 presets across enter /
   exit / emphasis / loop / SVG.

**Still open:**

7. **HTML-attribute naming:** `data-animin-*` — and should the
   attribute surface be in v0.1, or does JS-first ship first
   with attributes following?
8. **Framework bindings:** a later separate package, or
   explicitly out of scope for the library itself?

## 15. Next steps

1. ~~Settle the open questions in §14 (Samir)~~ — Q1–Q6 settled
   2026-12-03; Q7–Q8 for the spec to propose.
2. Write the spec — `docs/prd/spec.md` — locking the config
   schema, the primitives and their parameters, the CSS-variable
   naming, the composition model, and the size budget, with a
   measured comparison table.
3. Scaffold the package (ESM + types + zero deps), the size
   harness, and the demo page.
4. Build v0.1 in the usual flow: issue → branch → code → PR
   for review; never merge unreviewed.
