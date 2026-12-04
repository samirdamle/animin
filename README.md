# Animin

> The most versatile, most powerful JS/CSS animation library — with the
> smallest gzipped footprint.

[![core size](https://img.shields.io/badge/core%20size-13653%20B%20gzipped-brightgreen)](docs/prd/spec.md#13-size-budget--harness)

Animin is a CSS-native animation library: the browser's own animation
machinery (CSS animations and transitions, the Web Animations API, custom
properties) does the moving, and a tiny JS core configures, composes, and
orchestrates it. One declarative, JSON-able config animates HTML elements,
SVG elements, and images — from JS, HTML attributes, CSS, or plain JSON,
so human authors and AI coding agents target the same vocabulary.

**Status: v0.1 in development — not yet published to npm.** This repo
currently holds the scaffold plus steps 2–10 (config schema +
validation, compiler, primitives + easing, playback + composition,
triggers, SVG handling, reduced motion, the preset catalogue, and the
attribute + CSS surfaces). Library behaviour lands step by step
per [`docs/prd/spec.md`](docs/prd/spec.md) §18.

## Install

```sh
npm install @samirdamle/animin
```

(Package name reserved by the project; no published version yet. Until
the first release, work from a checkout: `pnpm install && pnpm build`.)

## Usage

```ts
import { animin } from "@samirdamle/animin";

animin(".hero-title", { preset: "fade-up" });
```

The API above is the v0.1 shape from the spec (§9). What works today is
the config schema and validation, the compiler, playback, triggers,
SVG handling, reduced motion, and the preset catalogue:

```ts
import { validate, totalDuration, AniminError } from "@samirdamle/animin";

const result = validate({ preset: "fade-up", duration: 800 });
// { valid: true, errors: [] }

const bad = validate({ preset: "fade-upp" });
// { valid: false, errors: [AniminError: preset: ... Did you mean "fade-up"?] }

totalDuration({ steps: [{ config: { preset: "fade-up" } }, { config: { preset: "fade-out" } }] });
// 1000
```

## Declarative surface (no build)

The same config, spelled in markup — `scan()` wires it. Attributes
map one-to-one to config fields (§10.2); `.an-<preset>` classes apply
a preset with defaults from the generated stylesheet (§10.3). Presets
must be imported first — the core alone resolves no preset names (§15),
so the presets entry is part of the no-build story too:

```html
<script type="module">
  import { scan } from "@samirdamle/animin";
  import "@samirdamle/animin/presets";
  scan();
</script>

<div data-animin="fade-up" data-animin-trigger="in-view">…</div>
<div class="an-fade-up">…</div>
```

`scan()` is explicit in bundled apps (the ESM build does not
auto-scan). Re-scanning is safe: already-wired elements are skipped.
For a custom (non-preset) animation in markup, the escape hatch is
`data-animin="custom"` with `data-animin-effects` holding a
JSON-encoded `PrimitiveConfig[]` — documented, but the JS API is the
recommended path for custom effects.

See the [product brief](docs/prd/product-brief.md) for the goal and the
[spec](docs/prd/spec.md) for the full API, the preset catalogue, and the
build order.

## Size

The core is the whole point, so it is measured, not claimed:

- **Core: 13,653 bytes gzipped** (minified 39,353 bytes), measured 2026-12-04
  with `pnpm size` — the harness's real number, not a target.
- **Budget: core ≤ 15,360 bytes gzipped** (spec §13). The harness fails
  the build over budget; raising the budget is a spec change, never a
  quiet edit.
- Measured exactly as the spec defines it: esbuild bundle + minify,
  then `gzip -9`. The preset catalogue is counted separately and
  tree-shaken.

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
```

Requires Node ≥ 20 and pnpm 10 (pinned via `packageManager`).

## Licence

MIT — see [LICENSE](LICENSE).
