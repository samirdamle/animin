---
"@samirdamle/animin": minor
---

Add the `page-turn` preset (3D perspective, #110): single-sided page turn over `tilt` + opacity, hinged at the left edge by default (`direction: "right"` for the right hinge; up/down invalid), Rule M in/out (600/400 ms), `angle`/`perspective`/`depth` parameters, explicit `origin` overriding the hinge, declarative `data-animin="page-turn"` plus `data-animin-angle`/`-perspective`/`-depth`, and sequence-string options `ang:`/`per:`/`dep:`. Catalogue grows 25 → 26 presets; demo gallery gains the page-turn tile (22 tiles). Reduced motion degrades it to a fade.
