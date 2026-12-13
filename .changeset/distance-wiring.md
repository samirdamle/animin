---
"@samirdamle/animin": minor
---

Wire the `distance` parameter to `fade Exit direction left distance 64` (default 64), `float` (10), `shake` (8, peak amplitude — inner stops scale at 0.75×), `bounce` (12), and `assemble` (24, forwarded to each child's `directional fade`) (#121). Works via JS config, `data-animin-distance`, and sequence-string `dist:`; unspecified distance keeps the compiled name/keyframes/cssText byte-identical. `ken-burns` (fixed pan) and `marquee` (structural travel) still reject `distance`. Demo gallery Distance slider now reaches 7 of 22 tiles.
