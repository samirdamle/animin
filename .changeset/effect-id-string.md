---
"@samirdamle/animin": minor
---

Complete effect-ID string (#156): every option has a three-letter code
(`dur del eas org dir dst scl blr gap sft ang per dep rpt swg fil int
rdm trg once thr rev ent out`), smart per-preset defaults, canonical
`parseEffect`/`stringifyEffect` round-trip, `animin(el, string)`, and
gallery Copy ID + Swing/Repeat controls. Repetition migrates from
`iterations` to `repeat` (total plays, or `"forever"`) + `swing`
(boolean); playback `direction` values are removed — `direction` is
spatial travel only. No aliases (`dist:`/`soft:` are errors).
