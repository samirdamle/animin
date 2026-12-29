---
"@samirdamle/animin": patch
---

Add `registerAllPresets()` to the presets entry (#171): a bare
`import "@samirdamle/animin/presets"` is dropped by bundlers honouring
`sideEffects: false`, so registering the catalogue is now an explicit,
idempotent call. README/docs examples updated; consumer-bundle
regression test pins registration and single-preset tree-shaking.
