---
"@samirdamle/animin": minor
---

Preset consolidation 27 → 17 core presets (#150): name is the motion shape, Enter/Exit is `mode`, direction is a parameter. Removed with no aliases: fade-up/down/left/right, fade-out, rise-out, slide-out, zoom-out, blur-out, wipe-out; renamed zoom-in→zoom, blur-in→blur, wipe-in→wipe. `fade` gains optional travel `direction` + `distance` (default 24; distance without direction rejects). Removed-name errors name the exact replacement config. Gallery: 18 tiles (plain Fade + Directional fade).
