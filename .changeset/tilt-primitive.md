---
"@samirdamle/animin": minor
---

Add the `tilt` primitive (3D perspective, #108): `{ x, y, perspective, depth }` compiles to the locked `perspective() translate3d() rotateX() rotateY() rotate() scale()` transform with `--an-*-tilt-*` / `--an-perspective` / `--an-*-depth` variables, centre origin by default, SVG opacity-only degradation, and reduced-motion drop. 2D-only output is byte-identical. Core budget extended to 19,456 B gzipped.
