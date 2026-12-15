# @samirdamle/animin

## 0.1.0

### Minor Changes

- First release. Animin 0.1.0 ships the full v0.1 spec: config schema + validation (`validate()`, `AniminError`, JSON Schema), the two-path compiler (WAAPI + generated `@keyframes` sharing one keyframe representation), the nine primitives (opacity, translate, scale, rotate, filter, clip-path, stroke-dashoffset, tilt, mask) with the `smooth` easing default, playback + composition (`animin()`, `sequence()`, `Timeline`, stagger, interruption/reversal), the `coverflow()` 3D helper, all seven trigger types, SVG handling (`draw-in`, `assemble`, fill-box + centred origin), reduced-motion degradation, the 17-preset core catalogue with tree-shakeable per-preset entries, and the attribute + CSS surfaces (`data-animin-*`, sequence strings, `.an-*` classes, `scan()`). Enter/Exit is `mode: "in" | "out"` and direction is a parameter, not part of a preset name — `fade` with `direction`/`distance` covers the directional fades, and `zoom`/`blur`/`wipe`/`gradient-fade`/`page-turn` invert by mode. Core is 20,209 B gzipped against a 20,480 B budget; 933 tests. Includes the demo page (18-tile preset gallery, debug verification) and the measured comparison table (GSAP 3.15.1: 27,815 B; Motion 15.0.1: 72,604 B; Anime.js 5.0.0: 47,973 B).
