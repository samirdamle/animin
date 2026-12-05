# @samirdamle/animin

## 0.1.0

### Minor Changes

- First release. Animin 0.1.0 ships the full v0.1 spec: config schema + validation (`validate()`, `AniminError`, JSON Schema), the two-path compiler (WAAPI + generated `@keyframes` sharing one keyframe representation), the seven primitives (opacity, translate, scale, rotate, filter, clip-path, stroke-dashoffset) with the `smooth` easing default, playback + composition (`animin()`, `sequence()`, `Timeline`, stagger, interruption/reversal), all seven trigger types, SVG handling (`draw-in`, `assemble`, fill-box + centred origin), reduced-motion degradation, the 25-preset catalogue with tree-shakeable per-preset entries, and the attribute + CSS surfaces (`data-animin-*`, `.an-*` classes, `scan()`). Core is 13,653 B gzipped against a 15,360 B budget. Includes the six-act demo page and the measured §13 comparison table (GSAP 3.15.1: 27,815 B; Motion 15.0.1: 72,604 B; Anime.js 5.0.0: 47,973 B).
