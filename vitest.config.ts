// Vitest config — one alias, for the demo's package self-reference.
//
// `demo/src/*.ts` imports `@samirdamle/animin` by name, resolved through
// the package's own exports map (self-reference) — at runtime that means
// `dist/`, built by `pnpm build` before `pnpm build:demo`. But `pnpm test`
// runs before any build in CI, so `dist/` does not exist yet and the
// self-reference would fail to resolve. The alias points the same
// specifier at the real source for tests only: demo tests exercise the
// actual library code, not a stale bundle. esbuild never reads this
// file, so the production bundle is unaffected.
import { defineConfig } from "vitest/config";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // The longer specifier first: a string `find` is a prefix match,
      // so `@samirdamle/animin` alone would also swallow `/presets`.
      {
        find: "@samirdamle/animin/presets",
        replacement: resolve(ROOT, "src/presets/index.ts"),
      },
      {
        find: "@samirdamle/animin",
        replacement: resolve(ROOT, "src/index.ts"),
      },
    ],
  },
});
