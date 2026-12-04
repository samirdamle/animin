# Animin

> The most versatile, most powerful JS/CSS animation library — with the
> smallest gzipped footprint.

[![core size](https://img.shields.io/badge/core%20size-70%20B%20gzipped-brightgreen)](docs/prd/spec.md#13-size-budget--harness)

Animin is a CSS-native animation library: the browser's own animation
machinery (CSS animations and transitions, the Web Animations API, custom
properties) does the moving, and a tiny JS core configures, composes, and
orchestrates it. One declarative, JSON-able config animates HTML elements,
SVG elements, and images — from JS, HTML attributes, CSS, or plain JSON,
so human authors and AI coding agents target the same vocabulary.

**Status: v0.1 in development — not yet published to npm.** This repo
currently holds the scaffold only (package, build, tests, size harness,
CI). Library behaviour lands step by step per
[`docs/prd/spec.md`](docs/prd/spec.md) §18.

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

The API above is the v0.1 shape from the spec (§9) — it arrives with
step 2 (config schema + validation). What works today is the scaffold
entry point:

```ts
import { VERSION } from "@samirdamle/animin";
```

See the [product brief](docs/prd/product-brief.md) for the goal and the
[spec](docs/prd/spec.md) for the full API, the preset catalogue, and the
build order.

## Size

The core is the whole point, so it is measured, not claimed:

- **Core: 70 bytes gzipped** (minified 36 bytes), measured 2026-12-03
  with `pnpm size` — the harness's real number, not a target.
- **Budget: core ≤ 10,240 bytes gzipped** (spec §13). The harness fails
  the build over budget; raising the budget is a spec change, never a
  quiet edit.
- Measured exactly as the spec defines it: esbuild bundle + minify,
  then `gzip -9`. The preset catalogue is counted separately and
  tree-shaken.

The size figure on this page is refreshed from `pnpm size` after every
update — a stale size figure is a bug.

## Development

```sh
pnpm install   # install dependencies
pnpm build     # bundle + type declarations into dist/
pnpm test      # vitest
pnpm size      # rebuild + report the gzipped core size (fails over budget)
```

Requires Node ≥ 20 and pnpm 10 (pinned via `packageManager`).

## Licence

MIT — see [LICENSE](LICENSE).
