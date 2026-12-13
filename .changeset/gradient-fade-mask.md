---
"@samirdamle/animin": minor
---

Add the ninth `mask` primitive and the `gradient-fade` preset (#146): a stationary element revealed by a soft mask front travelling in `direction` (names travel — `"bottom"`, the default, reveals top → bottom), `softness` 0–1 (default 0.35), no translation and no whole-element opacity. Exit (Rule M) removes behind a front travelling the same direction. Custom effects can use `mask` directly; declarative `data-animin="gradient-fade"` plus `data-animin-direction`/`-softness`, sequence-string `dir:`/`soft:`, and the `.an-gradient-fade` class all work. Author masks are snapshotted and restored on cancel; reduced motion degrades it to a plain opacity fade. Catalogue grows 26 → 17 presets; demo gallery gains the Gradient fade tile (23 tiles). Core budget extended to 20,480 B gzipped (measured 19,930 B).
