# Animin Demo — Strategy & Plan

- **Status:** Draft for review — strategy first, spec follows
- **Date:** 2026-12-03
- **Owner:** Samir Damle
- **Author:** Neo (with Samir)
- **Repo:** `samirdamle/animin` (public, MIT)
- **Package:** `@samirdamle/animin`
- **Brief:** `docs/prd/product-brief.md` · **Spec:** `docs/prd/spec.md` (§18 step 11 is the demo page)

## 1. One-line pitch

> The demo is not a gallery of effects. It is a piece of evidence:
> a single elegant page that *is* a great hero, a great slide
> build, a great explainer, and a great story — all built with the
> library itself — so a visitor understands what Animin can do
> before they read a word of documentation, and a developer can
> copy the motion they just felt.

## 2. Who it is for

| Visitor | What they need in the first 30 seconds |
|---|---|
| **Evaluating developer** | Proof the library is real, small, and pleasant: a hero that moves beautifully, a size badge, a config they can copy in one click, install → first animation in under five minutes. |
| **AI coding agent (via its human)** | The preset catalogue as data, JSON configs beside every rendered result, and a playground that turns a config into motion — the same surfaces the spec promises in §14. |
| **Curious visitor / future user** | Delight. The page should feel designed, not engineered — motion with a point of view, not a fireworks show. |

The demo's job is twofold: **inform** (what can this do, exactly?) and
**inspire** (what could *I* make with this?). Every section must do at
least one of those; the best sections do both.

## 3. Design direction — elegant, not loud

Principles for the demo's own styling (the demo is the library's
first impression — it must look like the work of people who care
about motion):

1. **Editorial, not dashboard.** Generous whitespace, one idea per
   screen, big display type, quiet chrome. The page reads like a
   well-designed magazine spread that happens to move.
2. **Motion with a point of view.** Every animation on the page
   demonstrates a *use* — a headline arriving, a feature being
   pointed at, a diagram assembling — never motion for its own
   sake. No bouncing logos, no perpetual spinners as decoration.
3. **One accent, used sparingly.** Warm paper `#FAFAF7` / ink
   `#1B1B18` neutrals (shared with Samir's other projects, so his
   work reads as a family), with a single distinct accent for
   Animin. **Proposal: iris violet `#5B5BD6`** — creative and
   premium, clearly distinct from Walkdown's ocean green and
   nano-charts' chalk yellow. Contrast on paper to be verified
   AA in the spec (proposal, not decided).
4. **Type with character.** **Proposal: Fraunces (display serif)
   for hero headlines + Inter for UI and body** — editorial
   elegance up front, workhorse legibility everywhere else.
   Google Fonts with a system fallback, so the page is never
   broken offline. (Proposal, not decided.)
5. **Dark mode is a first-class citizen.** The demo ships light
   and dark themes from day one (the library's own theming story
   is CSS variables — the demo should prove it).
6. **Reduced motion is visible, not hidden.** A toggle in the
   chrome flips the whole page into reduced-motion mode (§12 of
   the spec), so the degradation can be inspected, not just
   claimed.
7. **Fast and honest.** The demo's own size badge shows the real
   measured core size (§13). A demo for the smallest animation
   library must itself be light.

## 4. Site structure

One page, six acts. Each act demonstrates a capability *by being
an example of it*.

| # | Act | What it demonstrates | What the visitor does |
|---|---|---|---|
| 1 | **Hero** | The library's headline case: staggered headline entrance, featured card, ken-burns image, CTA | Watches it arrive; replays it |
| 2 | **Preset gallery** | All 26 presets, each with its config beside it | Triggers each one; copies the config |
| 3 | **Use-case scenes** | Hero, presentation, explainer, story, UI (§5) | Walks through each scene; sees the same primitives in different jobs |
| 4 | **Playground** | Config editor → live preview → copy JSON + attributes | Writes a config; watches it move |
| 5 | **The 60-second explainer** | The spec §14.6 acceptance test, playable | Presses play; watches an SVG diagram build, captions, and image treatment in sequence |
| 6 | **Principles & proof** | Size badge, determinism, reduced-motion toggle, install snippet | Copies the install command; leaves convinced |

## 5. Use-case scenes (the heart of the demo)

Each scene is a complete, realistic artefact — not a toy. Each is
built from the same primitives and presets, which is itself the
argument: one small vocabulary, many jobs.

### 5.1 Website hero — "feature the thing"

A realistic product hero: eyebrow, display headline, subcopy,
two CTAs, and a featured card / image. The headline arrives
word-by-word (staggered `directional fade`), the featured card settles in
with `zoom`, the image breathes with `ken-burns`, and a small
badge pulses once (`pulse`, not looping — restraint). A replay
button and a "view config" toggle show the exact timeline JSON.
**Capability shown:** staggered entrances, hero composition,
image treatment, restraint.

### 5.2 Presentation — "build the slide"

A three-screen mini-deck (Walkdown-style stepwise reveal, built
with Animin, not Walkdown — the point is the motion, not the
player): bullet panels arrive one by one (`directional fade` + stagger),
a key number emphasizes (`pulse` + `heartbeat` on the reveal),
the closing screen wipes in. Keyboard/click to advance.
**Capability shown:** sequences, stagger, stepwise reveal,
emphasis on cue.

### 5.3 Explainer — "draw the diagram"

An SVG diagram that draws itself (`draw-in` on paths) and
assembles (`assemble` on groups), with captions revealing in step
(`directional fade`, timed to the build). The example: a tiny version of
the Confusion Matrix or a "how Animin works" diagram (config →
compiler → browser). Play/pause/scrub via the timeline.
**Capability shown:** SVG handling (the hardest part, and the
explainer case the library exists for), sequencing to narration.

### 5.4 Story — "tell it in pictures"

An image-led, chaptered story (3 chapters): full-bleed photos
with `ken-burns` drifts, chapter titles wiping in, captions
fading up on scroll (in-view triggers). The story: a day in a
city, a product journey, or a Santorini-style farewell — the
content matters less than the shape: chapters, pacing, images
that move slowly and deliberately.
**Capability shown:** loops, in-view triggers, scroll-paced
reveals, image treatments, pacing.

### 5.5 UI micro-interactions — "the small stuff, done right"

A row of realistic controls: buttons (hover lift + press),
cards (hover rise + shadow), a toggle, a toast notification
(entering with `directional fade`, exiting with `fade Exit direction top`), a loading
state. Each is a two-line config. **Capability shown:** hover /
focus / click triggers, interruption (`interrupt: "finish"` vs
`"cancel"`), small durations, reduced-motion behaviour.

## 6. Interactive elements

- **Preset gallery:** all 26 presets, each a card with a live
  trigger button, its default parameters, and its config shown
  beside it. Triggering one must never disturb the others.
- **Playground:** JSON config editor → live preview on a sample
  element → copyable JSON + equivalent `data-animin-*` form.
  Invalid JSON gets an `AniminError`-style message naming the
  field and the fix (the spec §3.4 error format, demonstrated).
- **Timeline player (the 60-second explainer):** play / pause /
  restart, progress bar, chapter markers. This is the spec §14.6
  acceptance test, playable on the page.
- **Copy buttons everywhere:** every config on the page copies
  with one click — the demo's conversion funnel is copy-paste.
- **Reduced-motion toggle + size badge** in the chrome (§3).

## 7. Tech & deployment

- **Stack:** static site, no framework. The demo is built with
  the library itself (dogfooding is the point — if the demo
  needs an effect the library cannot express, that is a spec
  bug). esbuild bundles the demo; the same build that produces
  `dist/` produces the demo bundle. Vanilla TS + plain CSS.
- **Hosting: GitHub Pages, via Actions. URL proposal:
  `https://samirdamle.github.io/animin/`** (the repo's Pages
  site root — the demo *is* the site for this repo, unlike
  Walkdown where the demo lives under `/demo/`).
- **Workflow: split build + deploy jobs from day one.** The
  Walkdown lesson (2026-12-01) is that a single-job
  `pages.yml` (build + upload + deploy in one job) can never
  be re-run — a re-run re-uploads and leaves two
  `github-pages` artifacts, which the deploy step refuses.
  The Animin workflow splits them so re-runs work, and the
  deploy job is the only one that touches Pages.
- **Trigger: push to `main` only** (the release branch, per the
  decided flow). Merges to `develop` do not deploy — the demo
  updates when `develop` merges into `main`. A PR preview is
  out of scope for v0.1 (note it as a later improvement, not a
  promise).
- **Content lives in the repo** (`demo/` directory at the repo
  root, alongside `src/`), so the demo and the library version
  together — a demo for v0.1.0 never drifts from v0.1.0's code.

## 8. Relationship to the library build order

Honest sequencing — the demo cannot be built with real animations
until the library exists. The demo follows the spec §18 build
order; it does not jump it:

| Demo phase | Depends on (spec §18 steps) | Notes |
|---|---|---|
| **P0 — this strategy + spec** | Brief + spec (done) | Strategy → review → spec → issue → branch → PR. |
| **P1 — Pages infra** | Step 1 scaffold (done, PR #7 merged) | Workflow + build wiring only; can start any time. No visuals yet. |
| **P2 — Shell + styling system** | Steps 2–5 (schema, compiler, primitives, composition) | Page structure, themes, type, chrome — motion-ready, content-light. |
| **P3 — Gallery + playground** | Steps 6–9 (triggers, SVG, reduced motion, presets) | Needs the real preset catalogue. |
| **P4 — Use-case scenes** | Step 10 (attribute + CSS surfaces) | Scenes use the attribute surface heavily (declarative markup). |
| **P5 — Explainer + polish** | Step 11 (demo page) + step 12 (docs + measurement) | The 60-second explainer, size badge, reduced-motion toggle, launch polish. |

P1 can start in parallel with step 2. P2–P5 track the library
steps; the demo is never ahead of the code it demonstrates.
**The demo never fakes motion:** no hand-written keyframes
standing in for Animin effects. If a scene needs an effect the
library does not have yet, the scene waits — a demo that cheats
is worse than a demo that is late.

## 9. Success criteria

- **A stranger understands the library in 30 seconds** (hero +
  gallery, no docs read) and can copy a working config in under
  five minutes.
- **Every v0.1 preset is visible and working** on the page
  before launch; every use-case scene runs on the real library.
- **The 60-second explainer plays correctly** — the spec §14.6
  test, in public.
- **The page itself is light:** demo bundle size published on
  the page; no framework, no tracking, no hero video.
- **Samir's eye test:** it reads as elegant on his phone and
  desktop — the same gate as Walkdown's demo.

## 10. Open questions (for Samir)

1. **Accent + type — accept iris violet `#5B5BD6` + Fraunces/Inter (§3)?** Recommendation: yes — distinct from Walkdown's ocean green, premium, editorial. If not, the fallback is a warm coral `#E85D3D`. Contrast to be verified AA in the spec either way.
2. **URL — demo at the Pages site root (`/animin/`)?** Recommendation: yes — the demo is the site for this repo.
3. **Should the explainer scene reuse a real Creo/SunoVideo-style story (e.g. the Confusion Matrix, or a Santorini image story)?** Recommendation: yes for the explainer (Confusion Matrix diagram — it is Samir's own content and the hardest SVG case); the story scene can use stock-style photos with a simple journey narrative.
4. **Walkdown cross-over — include a scene that is literally a Walkdown deck animated by Animin?** Recommendation: yes, as the presentation scene (§5.2) — it dogfoods both projects and shows the slideshow case honestly. (Not a dependency: the scene is Animin-driven, Walkdown is only the inspiration.)
5. **PR preview deployments for demo PRs?** Recommendation: no for v0.1 — main-only deploys keep the flow simple; revisit after launch.

## 11. Next steps

1. Samir reviews this strategy (this document) — amend or approve.
2. Write the demo spec (`docs/demo/spec.md` — proposed location;
   it is a build spec, not product strategy, so it lives beside
   the demo, not in `docs/prd/`), locking: the six acts and their
   exact content, the styling system (tokens, type scale, themes),
   the workflow file, the build wiring, and the phase plan.
3. Spec → issue → branch → PR (SOP), then build in phases
   P1–P5, tracking the library steps.
4. Launch: merge `develop` → `main` deploys the demo; announce
   with the library.
