---
"@samirdamle/animin": minor
---

Add the `coverflow()` helper (3D perspective, #109): JS-only multi-card layout over the `tilt` primitive — centre card flat, side cards rotated/pushed back per the §9.6 model, host owns state/input, re-calls animate from current positions (mid-flight sampled), invalid `active` clamps with a warning, reduced motion lays out flat/static. Demo gains a 7-card coverflow scene (Previous/Next, click, arrow keys, `n / 7` readout).
