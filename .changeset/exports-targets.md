---
"@samirdamle/animin": patch
---

Remove the broken `./style.css` export (no build step generated `dist/animin.css`; CSS is runtime-injected) and guard every exports target with a test (#168).
