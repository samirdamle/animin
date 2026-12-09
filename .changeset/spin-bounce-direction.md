---
"@samirdamle/animin": minor
---

`spin` and `bounce` follow their `direction` (#116): spin `right` (default) is clockwise and `left` anticlockwise (no `clockwise`/`anticlockwise` enum values; `top`/`bottom` invalid), bounce bounces toward `top` (default) / `bottom` / `left` / `right`. Unspecified output byte-identical for both. Works via JS config, `data-animin-direction`, and sequence strings (`spin dir:l`, `bounce dir:d`). Demo gallery Spin and Bounce tiles follow the panel Direction control.
