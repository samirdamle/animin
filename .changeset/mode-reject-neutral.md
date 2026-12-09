---
"@samirdamle/animin": minor
---

Breaking: `mode` on direction-neutral presets (`pulse`, `shake`, `bounce`, `wiggle`, `heartbeat`, `float`, `spin`, `marquee`, `ken-burns`, `assemble`) now fails validation instead of being silently ignored (#120). The error names the fix (`Remove mode.`) and applies on every surface: JS config, `data-animin-mode`, and sequence-string `ent`/`out` flags. Directional presets and custom `effects` keep Rule M inversion unchanged. Migration: delete `mode` / `data-animin-mode` / `ent` / `out` from neutral-preset uses — it never had an effect.
