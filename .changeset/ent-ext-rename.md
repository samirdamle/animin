---
"@samirdamle/animin": minor
---

Rename enter/exit spelling (#162): string flags are `ent`/`ext` (was `ent`/`out` — "zoom out" read as a visual direction) and JS/attribute mode is `mode: "enter" | "exit"` / `data-animin-mode="enter"|"exit"` (was `"in"`/`"out"`). No aliases: flag `out` errors with did-you-mean `ext`; `mode: "in"`/`"out"` reject naming `enter`/`exit`. Semantics and keyframes unchanged.
