# Animin

> The most versatile, most powerful JS/CSS animation library — with the
> smallest gzipped footprint.

[![core size](https://img.shields.io/badge/core%20size-11848%20B%20gzipped-brightgreen)](docs/prd/spec.md#13-size-budget--harness)

Animin is a CSS-native animation library: the browser's own animation
machinery (CSS animations and transitions, the Web Animations API, custom
properties) does the moving, and a tiny JS core configures, composes, and
orchestrates it. One declarative, JSON-able config animates HTML elements,
SVG elements, and images — from JS, HTML attributes, CSS, or plain JSON,
so human authors and AI coding agents target the same vocabulary.

**Status: v0.1 in development — not yet published to npm.** This repo
currently holds the scaffold plus step 2 (config schema + validation:
`validate()`, `totalDuration()`, `AniminError`, the TypeScript types,
and the generated JSON Schema). Library behaviour lands step by step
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

The API above is the v0.1 shape from the spec (§9) — `animin()` itself
arrives with the compiler in a later step. What works today is the
config schema and validation:

```ts
import { validate, totalDuration, AniminError } from "@samirdamle/animin";

const result = validate({ preset: "fade-up", duration: 800 });
// { valid: true, errors: [] }

const bad = validate({ preset: "fade-upp" });
// { valid: false, errors: [AniminError: preset: ... Did you mean "fade-up"?] }

totalDuration({ steps: [{ config: { preset: "fade-up" } }, { config: { preset: "fade-out" } }] });
// 1000
```

See the [product brief](docs/prd/product-brief.md) for the goal and the
[spec](docs/prd/spec.md) for the full API, the preset catalogue, and the
build order.

## Size

The core is the whole point, so it is measured, not claimed:

- **Core: 11,848 bytes gzipped** (minified 33,517 bytes), measured 2026-12-04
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
