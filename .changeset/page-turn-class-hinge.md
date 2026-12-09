---
"@samirdamle/animin": patch
---

Fix `.an-page-turn` rotating around centre instead of the hinge edge (#118): the generated class rule now carries the compiled `transform-origin`, and transform presets get an SVG-scoped `transform-box: fill-box` origin rule so class spellings on SVG targets match the JS/attribute spellings. An author's inline `transform-origin` still wins.
