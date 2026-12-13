# Animin — Technical Specification (v0.1)

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Owner:** Samir Damle
- **Author:** Neo (with Samir)
- **Repo:** `samirdamle/animin` (public, MIT)
- **Package:** `@samirdamle/animin`
- **Tracking:** Issue [#4](https://github.com/samirdamle/animin/issues/4) (spec)
- **Brief:** [`docs/prd/product-brief.md`](https://github.com/samirdamle/animin/blob/main/docs/prd/product-brief.md) (PR #2 merged into `main` at `33770a2`)
- **Note:** follow-up PR #3 (settled §14 decisions folded into the brief, targeting `develop`) is open. Branch flow from here: PRs → `develop`, `main` is the release branch.

Conventions in this spec: **[Decided]** marks a settled decision (Samir, 2026-12-03, or locked here by the brief). **[Proposal]** marks something this spec locks unless Samir objects — each carries a recommendation. Nothing is left as a bare open hole. Where a value is a number, it is the number: an engineer must be able to implement from this document without asking questions.

## 2. Goals / non-goals

**Goals.** [Decided] Animin v0.1 ships the smallest complete animation library that is still the most capable: a CSS-native engine (JS compiles config → native animation work; the browser moves), a single JSON-able config schema usable from JS, HTML attributes, CSS, and JSON, nine composable primitives, 27 named presets as data, sequence/stagger composition, declarative triggers, and AI-agent ergonomics (published JSON Schema, preset catalogue as data, deterministic output, errors that name the fix). Core ≤ 20 kB gzipped, hard and measured. ESM-only, zero dependencies, TypeScript types included.

**Non-goals (v0.1).** [Decided] Scroll-linked scrubbing (v0.2); spring/physics solver; framework bindings (separate package later, §17 Q8); GUI timeline editor; Lottie-style format/player; SVG attribute animation beyond CSS (e.g. `d` path morphing); CJS build (only if users ask). **Non-goals, ever:** a video editor/renderer; a game engine; a kitchen-sink match for a full tween engine's plugin ecosystem.

## 3. Config schema

One schema, three spellings (JS object, HTML attributes, JSON document). The JS object is canonical; the others parse into it (§9, §10). A config is always JSON-able: no functions, no class instances, no DOM references inside the config itself (targets are passed separately in JS, or named by selector in JSON).

### 3.1 Single animation — `AnimationConfig`

```ts
interface AnimationConfig {
  preset?: PresetName;                    // default: none — custom effects below
  effects?: PrimitiveConfig[];            // default: [] (see rule A)
  duration?: number | string;             // default: 600 (ms)
  delay?: number | string;                // default: 0 (ms)
  easing?: EasingName | string;           // default: "smooth"
  origin?: string;                        // default: none — SVG centre (fill-box) / HTML browser default (Rule N)
  iterations?: number | "infinite";       // default: 1
  direction?: "normal" | "reverse"        // default: "normal"
    | "alternate" | "alternate-reverse";
  fill?: "none" | "forwards" | "backwards" | "both"; // default: "both"
  trigger?: TriggerConfig;                // default: { type: "load" }
  mode?: "in" | "out";                    // default: the preset's natural direction
  interrupt?: "cancel" | "finish";        // default: "cancel"
  reducedMotion?: "auto" | "opacity" | "instant" | "off"; // default: "auto"
  target?: string | string[];             // default: none (JS API passes target separately)
}
```

- **Rule A (preset vs effects):** exactly one of `preset` / `effects` must be present. If both are present, `effects` wins and `preset` is ignored (no error — explicit beats named). If neither is present, validation fails: `preset|effects: one of "preset" or "effects" is required. Add preset: "fade-up", or effects: [{ name: "opacity", from: 0, to: 1 }].`
- **Rule B (time values):** `duration` / `delay` accept a number (milliseconds) or a CSS time string (`"600ms"`, `"0.6s"`). Canonical form is a number of ms. Range: `0 ≤ value ≤ 60000`. A value outside the range fails validation (durations above 60 s are a sequence's job, not one animation's).
- **Rule C (iterations):** a number `≥ 1` (fractional values allowed, e.g. `1.5`) or `"infinite"`. `0` fails validation.
- **Rule D (unknown fields):** any field not in the schema fails validation with the full allowed-field list (§3.4). There is no silent ignoring of typos — a mistyped `durration` must not silently animate at the default.
- **Rule E (preset parameters):** a preset use may override any timing field (`duration`, `delay`, `easing`, `iterations`, `direction`, `fill`) and any of the preset's named parameters (e.g. `distance` for `fade-up`, §8). Overrides are plain fields on the same config object: `{ preset: "fade-up", duration: 800, distance: 32 }`. An override naming a parameter the preset does not have fails validation (e.g. `distance` on `spin`).
- **Rule M (mode — every preset works in both directions):** `mode` inverts a preset (or a custom effect) at compile time: `from` ↔ `to` swap, keyframe arrays reverse. `mode: "in"` is the preset's natural direction for enter presets and the inverted direction for exit presets; `mode: "out"` is the reverse. The duration default follows the *effective* mode, not the preset's family: effective `in` → 600 ms, effective `out` → 400 ms — unless `duration` is set explicitly, which always wins. Examples: `{ preset: "zoom-in", mode: "out" }` is a zoom-out exit (scale `1 → 0.9`, fading); `{ preset: "zoom-out", mode: "in" }` is a zoom-in entrance (scale `0.9 → 1`, fading). The mode inversion is *not* always the same motion as the opposite-family preset: reversing `fade-up` moves the element *down* while fading (`0 → +distance`), while `rise-out` moves it *up* (`0 → -distance`) — both are legitimate exits and both exist. `mode` is semantic inversion at compile time; `direction: "reverse"` is low-level playback reversal (§5.3) — the two compose, and using both together returns to the natural direction. `mode` is what authors and agents use; `direction` is the escape hatch. Direction-neutral presets (emphasis, loop, `assemble` — natural direction null, §8) take no `mode`: passing one is a validation error (`mode: expected no mode ("pulse" is direction-neutral), got "out". Remove mode.`), on every surface — JS config, `data-animin-mode`, and the sequence-string `ent`/`out` flags (whole-string failure, §10.4). Custom `effects` keep `mode` (it inverts them), including when effects win over a neutral preset name (Rule A). (#120)

- **Rule N (origin):** `origin` is a CSS `transform-origin` value — keywords, lengths, or percentages, e.g. `"50% 100%"` (a gauge needle pivoting from its base), `"left top"`, `"10px 20px"`. It overrides the default in both paths: for SVG targets the fill-box + `center` normalisation (§11), for HTML targets the browser default. It applies to the whole animation, never per effect, and is direction-independent: `mode` does not affect it. Validation is a non-empty string only — full grammar checking would cost bytes for a value CSS itself ignores silently when invalid; a non-string or empty value fails validation with the `AniminError` shape (§3.4, field `"origin"`). The `data-animin-origin` attribute mapping belongs to the step-10 attribute surface (§10), not to this field.

### 3.2 Primitive — `PrimitiveConfig`

```ts
interface PrimitiveConfig {
  name: "opacity" | "translate" | "scale" | "rotate"
      | "filter" | "clip-path" | "stroke-dashoffset" | "tilt" | "mask";   // required
  from?: PrimitiveValue;              // default: identity (no visible change)
  to?: PrimitiveValue;                // default: identity
  keyframes?: PrimitiveValue[];       // default: none — overrides from/to
  // per-primitive value shapes (see §4):
  //   opacity: number 0..1
  //   translate: { x?: Length, y?: Length }   (number = px)
  //   scale: number | { x?: number, y?: number }
  //   rotate: number (degrees) | string ("45deg")
  //   filter: { blur?: Length, brightness?: number }
  //   clip-path: { shape: "inset", from: string, to: string }
  //   stroke-dashoffset: { from?: number | "length", to?: number }
  //   tilt: { x?: number, y?: number, perspective?: number, depth?: number }
  //   mask: { direction?: "top"|"bottom"|"left"|"right", softness?: number,
  //           at?: number, hide?: boolean }   // softness/at 0..1 (#146)
}
```

- **Rule F:** `from` and `to` default to the identity value of the primitive (opacity `1`, translate `{x:0,y:0}`, scale `1`, rotate `0`, filter `{blur:0, brightness:1}`, clip-path `inset(0)`, dashoffset `0`, tilt `{x:0, y:0, depth:0}`, mask `{at:1}`). A primitive whose `from` equals its `to` is legal and a no-op — presets and authors supply the values; the primitive itself never invents motion.
- **Rule G:** `keyframes`, when present, is the full keyframe list and `from`/`to` are ignored. It must have ≥ 2 entries. This is how multi-step presets (`shake`, `bounce`, `wiggle`, `heartbeat`, §8) are expressed — still data, still over one primitive.
- **Rule H (lengths):** a `Length` is a number (pixels) or a CSS length string (`"24px"`, `"10%"`, `"2em"`). Percentages resolve against the target's own box, per CSS. A bare string that is not a valid CSS length fails validation.

### 3.3 Sequence — `SequenceConfig`

```ts
interface SequenceConfig {
  steps: Step[];                          // required, ≥ 1
  mode?: "serial" | "parallel";           // default: "serial"
  stagger?: StaggerConfig;                // default: none (steps start per mode)
  trigger?: TriggerConfig;                // default: none — outermost trigger only (§5.4)
}

interface Step {
  target?: string | string[];             // default: sequence target (JS: passed to sequence())
  config: AnimationConfig | SequenceConfig; // a step is an animation or a nested sequence
  at?: number | string;                   // default: none — absolute start offset within the sequence (ms)
}

interface StaggerConfig {
  gap?: number | string;                  // default: 80 (ms)
  from?: "first" | "last" | "center" | "edges"; // default: "first"
}
```

- **Rule I:** `steps` must be a non-empty array. A step's `config` may itself be a `SequenceConfig` (nesting). Nesting depth is unbounded by the schema; authors are advised to keep it ≤ 3 for readability. A sequence cannot contain itself — impossible in JSON, and a JS object cycle fails validation (`steps: cyclic sequence detected. Break the cycle — a sequence cannot contain itself.`).
- **Rule J (per-step overrides):** timing lives on steps, never on the sequence — there is no sequence-level `duration` or `easing` field (a sequence carrying one fails validation: `duration: sequences do not take a duration — it is computed from the steps. Set duration on the step configs.`). A step's `config` carries its own timing; nothing inherits.
- **Rule K (stagger semantics):** `stagger` is a sequence-level field: it lives on the sequence, never on a step config — a step config carrying `stagger` fails validation (Rule D; `stagger` is not an `AnimationConfig` field, §3.1). It has two effects. (1) Step offset: step *i* starts at `i × gap` after its mode-determined start (serial mode: after the previous step finishes *plus* `i × gap`). (2) Element offset: when one step targets many elements, element *j* starts an additional `offset(j) × gap` after the step's start, where `offset(j)` is the element's rank in the `from` order (§5.2). `from: "center"` starts from the middle element(s) outward; `"edges"` starts from both ends inward; `"last"` reverses the order. For an even count, `"center"` starts from the two middle elements simultaneously.
- **Rule L (total duration):** serial: `Σ step durations + Σ stagger offsets`; parallel: `max(step durations + offsets)`. Computed by the compiler and exposed on the returned Timeline (§9.2) as `totalDuration`. It is a computed value, never an input. Two computations, one rule: the pure `totalDuration(config)` counts step-level stagger only — an `assemble` step counts as its one-child floor (600 ms) because the children are only known at runtime, and a multi-target step counts its configured duration, not its element offsets. The Timeline's `totalDuration` is the scheduled end: once targets resolve it counts the expanded assemble children (`(n−1) × gap + child duration`) and the within-step element offsets of multi-target steps, so a step finishes when its last element finishes and serial step *n+1* starts after it. The timing module (`src/timing.ts`, #138) is the single source for this rule: `totalDuration()`, `scheduledTotal()`, `degraded()` and `staggerOffset()` are the only implementations of the cursor, stagger and degradation maths — the validator, compiler, playback and scanner all read them, and the demo module (`demo/src/timing.ts`, #137) mirrors them under the same shared test vectors.

### 3.4 Validation and errors

- `animin.validate(config): { valid: boolean; errors: AniminError[] }` — pure, no side effects, never throws. The JS API (§9) calls it first and throws the first error.
- Error shape (thrown as `AniminError`, an `Error` subclass with these fields):

```ts
interface AniminError {
  code: "ANIMIN_INVALID_CONFIG" | "ANIMIN_UNKNOWN_PRESET"
      | "ANIMIN_UNKNOWN_TARGET" | "ANIMIN_UNSUPPORTED";
  field: string;        // dotted path, e.g. "steps[1].config.duration"
  received: unknown;    // JSON-able rendering of the bad value
  expected: string;     // what was expected, e.g. "a number of ms, 0–60000"
  fix: string;          // the concrete correction, e.g. "Use duration: 600."
}
```

- Message format (single line, always): `AniminError: <field>: <problem>. <fix>.` Example: `AniminError: duration: expected a number of ms, 0–60000, got -200. Use duration: 600.` Every error names the field and the fix — no bare "invalid config" errors exist anywhere in the library.
- Unknown preset: `code: ANIMIN_UNKNOWN_PRESET`, `field: "preset"`, `fix` names the closest valid preset name by edit distance (e.g. `Did you mean "fade-up"?`).

### 3.5 JSON Schema sketch

Published at `schema/animin.schema.json` in the repo and shipped in the npm package (§14). Sketch (authoritative file is generated from the TypeScript types — one source of truth, §14.2):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://github.com/samirdamle/animin/schema/animin.schema.json",
  "title": "Animin animation config",
  "type": "object",
  "properties": {
    "preset": { "type": "string" },
    "effects": { "type": "array", "items": { "$ref": "#/$defs/primitive" } },
    "duration": { "type": ["number", "string"], "minimum": 0, "maximum": 60000 },
    "delay": { "type": ["number", "string"], "minimum": 0, "maximum": 60000 },
    "easing": { "type": "string" },
    "origin": { "type": "string" },
    "iterations": { "type": ["number", "string"], "minimum": 1 },
    "direction": { "enum": ["normal", "reverse", "alternate", "alternate-reverse"] },
    "fill": { "enum": ["none", "forwards", "backwards", "both"] },
    "trigger": { "$ref": "#/$defs/trigger" },
    "mode": { "enum": ["in", "out"] },
    "interrupt": { "enum": ["cancel", "finish"] },
    "reducedMotion": { "enum": ["auto", "opacity", "instant", "off"] },
    "target": { "type": ["string", "array"], "items": { "type": "string" } }
  },
  "additionalProperties": false,
  "$defs": {
    "primitive": {
      "type": "object",
      "required": ["name"],
      "properties": {
        "name": { "enum": ["opacity", "translate", "scale", "rotate",
                            "filter", "clip-path", "stroke-dashoffset"] },
        "from": {}, "to": {}, "keyframes": { "type": "array", "minItems": 2 }
      },
      "additionalProperties": false
    },
    "trigger": {
      "type": "object",
      "required": ["type"],
      "properties": {
        "type": { "enum": ["load", "in-view", "hover", "focus",
                            "click", "event", "manual"] }
      },
      "additionalProperties": true
    }
  }
}
```

`additionalProperties: false` is load-bearing: it is what makes a typo a validation error instead of a silent default, in JSON as in JS. The full generated file adds the `SequenceConfig` / `Step` / `StaggerConfig` definitions from §3.3 under `$defs`, with the same `additionalProperties: false` rule.

## 4. Primitives

Eight atoms. Every preset in §8 is data over these; no preset has code of its own. Each primitive compiles to one entry in a single compiled keyframe set per animation (all primitives of one animation share one `@keyframes` rule / one WAAPI `Keyframe[]` — never one animation per primitive).

### 4.1 Parameter and compilation table

| Primitive | Parameters (`from` / `to`, or `keyframes`) | Value range / units | Compile target |
|---|---|---|---|
| `opacity` | number | `0–1` | CSS `opacity` in keyframes |
| `translate` | `{ x?: Length, y?: Length }` (number = px) | any CSS length | CSS `transform: translate(x, y)` |
| `scale` | number, or `{ x?: number, y?: number }` | `> 0` (0 or negative fails validation) | CSS `transform: scale(...)` |
| `rotate` | number (deg) or string (`"45deg"`, `"0.5turn"`) | any angle | CSS `transform: rotate(...)` |
| `filter` | `{ blur?: Length, brightness?: number }` | blur `≥ 0`; brightness `≥ 0` | CSS `filter: blur() brightness()` |
| `clip-path` | `{ shape: "inset", from: string, to: string }` + `direction?: "top" \| "bottom" \| "left" \| "right"` | inset strings, e.g. `inset(0 0 100% 0)` | CSS `clip-path: inset(...)` |
| `stroke-dashoffset` | `{ from?: number \| "length", to?: number }` | px in SVG user units; `"length"` = measured path length | WAAPI only (§4.3, §11) |
| `mask` | `{ direction?: "top" \| "bottom" \| "left" \| "right", softness?: number, at?: number, hide?: boolean }` | direction names travel (`bottom` = front top → bottom, default); `softness` feather fraction `0–1` (default `0.35`); `at` front progress `0–1` (default `1`); `hide` removes behind the front | CSS `mask-image: linear-gradient(...)` (+ `-webkit-mask-image`) — stationary soft travelling fade (#146) |
| `tilt` | `{ x?: number, y?: number, perspective?: number, depth?: number }` | `x`/`y` rotateX/rotateY degrees `-180–180`; `perspective` px `> 0` (default 1000); `depth` translateZ px `-2000–2000` (negative = away) | CSS `transform: perspective(p) translate3d(x, y, depth) rotateX() rotateY()` (3D perspective, #108) |

- **Transform order (locked):** when one animation uses several transform primitives, the compiled `transform` is always `translate(x, y) rotate(a) scale(sx, sy)` — translate, then rotate, then scale. With `tilt` present the locked 3D order is `perspective(p) translate3d(x, y, depth) rotateX(a) rotateY(b) rotate(a) scale(sx, sy)` (`rotate`/`scale` fragments only when those primitives are used; `perspective()` only when tilt is used, so 2D-only output is byte-identical to pre-tilt). Authors cannot reorder; predictability beats flexibility here, and any order can be expressed by splitting into two animations. Perspective is a constant of the tilt primitive — the first specified value wins for every stop (default `1000px`) — not an animated value. Tilt rotates around the centre by default; Rule N `origin` wins. The target-effect module (`src/target.ts`, #143) owns the centre-origin decision and the single `perspective(` test, decided once per compiled animation.
- **Identity defaults (§3.2 Rule F):** `opacity 1`, `translate {0,0}`, `scale 1`, `rotate 0`, `filter {blur: 0, brightness: 1}`, `clip-path inset(0)`, `dashoffset 0`, `tilt {x:0, y:0, depth:0}` (perspective alone is legal and a visual no-op), `mask {at:1}` (fully revealed).
- **Mask semantics (#146):** the element is stationary — no translation, no whole-element opacity; only the mask gradient's front travels. The mask image is `1 + softness` of the element along the travel axis and `mask-position` carries the motion (browsers do not interpolate `mask-image` gradients — the change is discrete), so `at: 1` is wholly visible and `at: 0` wholly hidden; the feather trails the leading edge by `softness`. Rule M inversion of a mask toggles reveal ↔ `hide` and keeps the front travelling the same direction (Exit removes behind the front — top first for `direction: "bottom"`); it is not a from ↔ to retreat. An author-supplied inline `mask-image` is snapshotted by the target-effect module, overridden while the animation runs, and restored exactly on cancel/remove. A mask can clip the element's own focus outline: on a focusable masked element, draw the focus indicator on a parent that is not masked. Reduced motion degrades a mask-only animation to a plain opacity fade ≤ 200 ms (§12).
- **Multi-keyframe primitives:** `keyframes` entries use the same value shapes as `from`/`to`. Offsets are evenly spaced unless an entry is an object `{ value, offset }` with `offset` in `0–1`. Offsets must be non-decreasing; a decreasing offset fails validation.

### 4.2 CSS custom properties — naming [Proposal]

**Recommendation: `--an-*`.** The brief left naming to this spec. `--animin-*` is clearer in isolation, but the variable names appear in generated CSS on every animated element, in every keyframe rule, and in every doc example — the library's whole point is bytes. `--an-` saves 4 bytes per occurrence, ~6 variables per animation, and stays unambiguous: it is the library's own namespace inside its own generated stylesheet, and authors in normal use override via config fields, not raw variables. The full set:

| Variable | Meaning | Example |
|---|---|---|
| `--an-duration` | duration (ms) | `600ms` |
| `--an-delay` | delay before start (ms) | `0ms` |
| `--an-easing` | easing — per-keyframe timing functions (§4.3) | `cubic-bezier(0.22,1,0.36,1)` |
| `--an-iterations` | iteration count | `1` |
| `--an-distance` | translate distance for directional presets (px) | `24px` |
| `--an-x`, `--an-y` | translate from-values | `0px`, `24px` |
| `--an-scale` | scale from-value | `0.9` |
| `--an-rotate` | rotate from-value | `0deg` |
| `--an-blur` | blur from-value | `8px` |
| `--an-clip` | clip-path from-value | `inset(0 0 100% 0)` |
| `--an-dash` | dashoffset from-value (px) | `320` |
| `--an-mask` | mask-image from-value | `linear-gradient(to bottom, black 74.074074%, transparent 100%)` |
| `--an-from-tilt-x`, `--an-to-tilt-x` | tilt rotateX from/to values | `0deg` |
| `--an-from-tilt-y`, `--an-to-tilt-y` | tilt rotateY from/to values | `-45deg`, `0deg` |
| `--an-perspective` | tilt perspective (constant) | `1000px` |
| `--an-from-depth`, `--an-to-depth` | tilt depth (translateZ) from/to values | `-140px`, `0px` |

Rules: the compiler writes timing variables on the target element's inline style; value variables are written only for primitives the animation actually uses. A keyframe rule references the variables (e.g. `from { opacity: var(--an-from-opacity, 0) }`) — so retuning in plain CSS works without re-compiling: changing `--an-duration` on an element retunes its next run. `--an-easing` feeds the per-keyframe timing functions (§4.3, #94): each keyframe block references it with the compiled easing as fallback, so retuning the easing in plain CSS still works without re-compiling — the animation-level timing function is linear. Variables are the parameter channel; the config is the source of truth at authoring time.

### 4.3 Compilation — two paths, one keyframe representation

The compiler produces a **compiled keyframe set**: `{ keyframes: Keyframe[], timing: { duration, delay, easing, iterations, direction, fill }, name: string }`. Both runtime paths consume it:

- **JS API path → WAAPI.** `animin()` calls `element.animate(keyframes, timing)` and returns the native `Animation` (§9). This path is used whenever playback control, interruption, or reversal is possible — i.e. always for the JS API.
- **Declarative path → generated CSS.** The attribute/CSS surfaces (§10) cannot call WAAPI at parse time, so the compiler emits a real `@keyframes <name>` rule into a generated `<style>` element (one per document, appended to `<head>`), plus a class that applies it with the timing variables. Same keyframe data, same name, same motion.

**Easing lives on the keyframes (#94).** The resolved easing is attached to every keyframe but the last, so each segment carries it — in WAAPI as the keyframe's `easing`, in the generated CSS as `animation-timing-function:var(--an-easing,…)` inside the keyframe block, with `--an-easing` still the retune knob. The animation-level easing is `linear` on both paths (the `element.animate()` options and the generated class rule): a non-linear easing at the animation level warps the offset-defined beats, because it transforms the progress the offsets are measured in — the #94 zoom defect, where the fade beat the offsets place at 50% ended at ~14% of wall time instead. Single-segment animations are unaffected in behaviour (one segment carrying the easing ≡ the same easing at the animation level); multi-beat presets (zoom, blur) get their specified beat boundaries in wall time. `timing.easing` still carries the resolved easing — it is the source the keyframes are stamped from.

**Keyframe naming (deterministic):** `an-<hash>`, where `<hash>` is the first 6 hex characters of the FNV-1a 32-bit hash of the canonical JSON of the compiled keyframe set (keys sorted, numbers canonicalised). Same config → same name, on every machine, every load — so rules are deduplicated by name and the catalogue is stable for agents (§14). Hash collisions across distinct keyframe sets are possible in principle (24 bits); on collision the compiler appends `-2`, `-3`, … and the collision is a warning, not an error — the catalogue is small enough that this should never fire in practice.

**WAAPI-only primitives:** `stroke-dashoffset` needs the runtime path length, so it always goes through WAAPI even on the declarative path (the attribute scanner calls `animin()` for it — §10.3). If `Element.prototype.animate` is missing (ancient browser), `animin()` sets the end state instantly and logs one `console.warn` per page load — graceful degradation, never a crash (§9.4).

## 5. Composition model

### 5.1 Sequence

- **Serial (default):** step *n+1* starts when step *n* finishes — its `duration × iterations + delay`, plus stagger offset if any, **plus its within-step span**: a multi-target step finishes when its last element finishes (element offsets, §5.2), and an `assemble` step finishes when its last child finishes (`(n−1) × gap + child duration`, §11). A step's own `delay` counts inside its slot.
- **Parallel:** all steps start at the sequence start (plus stagger offsets / `at`).
- **`at` (absolute offset):** a step with `at: 400` starts 400 ms after the sequence start regardless of mode. `at` composes with the sequence's `stagger`: the step's stagger offset (`i × gap`, §3.3 Rule K) adds to `at` — serial: `max(previous step's finish, sequence start + at) + i × gap`; parallel: `at + i × gap`. A step never carries its own `stagger` (§3.3).
- **Total duration** is computed per §3.3 Rule L and exposed as `timeline.totalDuration` (ms). Duration is computed, never declared: a sequence has no `duration` field (§3.3 Rule J). The Timeline's value is the scheduled end (Rule L) — it counts within-step stagger spans and assemble expansions once targets resolve, where the pure `totalDuration()` counts step-level stagger only.

### 5.2 Stagger across targets

`stagger` lives on the sequence (§3.3), never on a step config — a step config carrying `stagger` fails validation (§3.1, Rule D). It schedules the sequence's steps *and* the elements inside a multi-target step. Step *i* starts at `i × gap` after its mode-determined start (§3.3 Rule K); when one step targets *N* elements, element *j* starts an additional `offset(j) × gap` after the step's start, where the order is document order re-sorted by `from`: `first` = document order; `last` = reversed; `center` = middle element(s) first, then outward (offsets 0, 1, 1, 2, 2, …); `edges` = outermost first, then inward. Default `gap: 80`, `from: "first"`.

The common authoring pattern for "one config over *N* elements" is a nested parallel sequence — one step per element, each targeting one element, with the stagger on the nested sequence (the demo's `staggerSteps` helper, demo spec §4): element *i* starts at `i × gap`, and the nested sequence's total is `(N−1) × gap + duration`. The declarative surfaces group siblings the same way (§10.2): elements sharing one config and one stagger value are one config targeting *N* elements.

### 5.3 Interruption and reversal (mid-flight)

- **Interruption:** calling `play()` on a target that already has a running Animin animation, with `interrupt: "cancel"` (default), cancels the running animation and starts the new one from the new config's `from` state. With `interrupt: "finish"`, the running animation jumps to its end state (`finish()`), then the new one starts. There is no queueing in v0.1 — an animation either cancels or finishes what is running; a queue is a timeline's job, not a single animation's.
- **Reversal:** `animation.reverse()` (native WAAPI) plays the current keyframes backwards from the current position. For a declarative-path (CSS keyframe) animation there is no live object to reverse — reversal is a JS-API-only capability, and the docs say so. Reversing a finished animation replays it backwards from its end state.
- **Mode vs reversal:** `mode: "out"` (§3.1 Rule M) is compile-time inversion — it *defines* the animation as an exit, with the exit duration default. `reverse()` is run-time playback reversal of an animation already defined. Prefer `mode` when authoring an exit; use `reverse()` for hover/focus leave-behaviour and imperative control (§6).
- **Pause:** `pause()` freezes at the current position; `play()` resumes. On a `Timeline`, `play()` resumes from the pause point: a step whose currentTime has reached the end of its active interval is skipped — it stays at its end state — the in-flight step continues, later steps keep their schedule, so `play()` never replays a finished step (#66). The check is on currentTime, not playState: `pause()` holds a finished animation at its end and flips its playState to "paused" (verified in real Chromium), so playState cannot tell a finished step from an in-flight one. `play()` on a fully finished timeline is a no-op. `restart()` replays the whole timeline from the top (rewind every step, including finished ones, then play). `cancel()` returns the element to its pre-animation state (per `fill: "both"`, the `from` state is held only while the animation is active — after cancel, inline styles the compiler set are removed, except CSS variables, which persist as harmless inert state).
- **Finished state:** with `fill: "both"` (default), the end state holds after the animation finishes until cancelled or replaced. With `fill: "none"`, the element returns to its pre-animation state on finish.

### 5.4 Nesting rules

A step may be a nested sequence. Nesting is transparent to timing: a nested sequence is one step whose duration is its own total duration. There is no limit on nesting depth in the schema; the compiler recurses. A nested sequence's triggers are ignored — only the outermost sequence's trigger fires (a nested trigger is a validation error: `steps[i].config.trigger: triggers are only allowed on the outermost config. Move the trigger to the top level.`). This keeps "what starts this" a single, answerable question.

## 6. Triggers

Trigger config: `{ type, ...params }`. Only one trigger per animation/sequence (the outermost). Defaults in parentheses.

| Trigger | Semantics |
|---|---|
| `load` (default) | Plays as soon as `animin()` is called (JS), or on `DOMContentLoaded` for the attribute surface (§10). `delay` counts from the trigger firing. |
| `in-view` | `IntersectionObserver` on the target. Fires when the visible ratio first reaches `threshold` (default `0.2`). `rootMargin` default `"0px"`. `once` default `true`: observer disconnects after the first fire. `once: false`: replays on every entry into view; on exit the element returns to its `from` state (fill is honoured on re-entry, not while out of view). The observer is created per animation and disconnected on `cancel()` or element removal (a `MutationObserver` is **not** used — if the target is removed from the DOM, the animation is cancelled, the observer disconnects, and the animation's `finished` promise rejects with the platform `AbortError` (a `DOMException` with `name: "AbortError"`). No library-level `finished` wrapper is provided — to re-animate, re-add the target and call `animin()` again.). |
| `hover` | Plays on `pointerenter`, reverses on `pointerleave` (native `reverse()`). `reverse` default `true`; with `reverse: false` the animation completes and holds its end state until the next enter. No hover-intent delay in v0.1 (`delay` applies, intent does not — §17 Q9). Uses pointer events, so touch tap-and-hold also triggers; a plain tap fires `pointerenter` + `pointerleave` immediately and the animation reverses — documented, accepted. |
| `focus` | Plays on `focus`, reverses on `blur`. Same `reverse` default as hover. Only meaningful on focusable elements; on a non-focusable target the trigger is wired but never fires (no error — the author may make it focusable later). |
| `click` | Plays on `click`. If already running, the `interrupt` rule (§5.3) applies. No toggle behaviour in v0.1 — a second click restarts (cancel) or finishes-then-restarts, per `interrupt`. |
| `event` | Plays when a `CustomEvent` of `name` (required — missing `name` fails validation) fires on the target (`target: "self"`, default) or on `document` (`target: "document"`). `event.detail.animin`, if present and an object, is merged as config overrides for that run only (validated as config fields; invalid keys are ignored with a `console.warn`, not an error — event payloads are untrusted input). |
| `manual` | No trigger is wired. The animation only runs when the returned `Animation.play()` is called. This is the trigger for every sequence driven by a voiceover clock, a slideshow controller, or test code. |

Trigger params (`threshold`, `rootMargin`, `once`, `reverse`, `name`, `target`) are validated per trigger type: a param that belongs to another trigger type fails validation (e.g. `threshold` on a `click` trigger).

## 7. Easing

Named set (locked). Names resolve to CSS easing values; a raw `cubic-bezier(...)` or `steps(...)` string passes through unchanged, and any other string fails validation.

| Name | Value | Character |
|---|---|---|
| `linear` | `linear` | constant speed |
| `ease` | `ease` | CSS default |
| `ease-in` | `cubic-bezier(0.42, 0, 1, 1)` | slow start |
| `ease-out` | `cubic-bezier(0, 0, 0.58, 1)` | slow end |
| `ease-in-out` | `cubic-bezier(0.42, 0, 0.58, 1)` | slow both ends |
| `smooth` **(default)** | `cubic-bezier(0.22, 1, 0.36, 1)` | fast start, long gentle decel — the library's signature default |
| `overshoot` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | passes the end value slightly, then settles (y > 1 is valid CSS) |

Default easing for every animation and preset is `smooth`, unless a preset overrides it (spin/marquee use `linear` — a loop with easing would visibly hitch at the wrap point). Custom easings are registered with `animin.registerEasing(name, value)` (§9.3); a registered name behaves exactly like a built-in one, including in the JSON Schema (which lists only the built-ins — custom easings validate at runtime, not in JSON Schema).

## 8. Preset catalogue

Every preset is a data record: `{ name, primitives, defaults }`. Presets live in `src/presets/` as data, are registered in the preset registry, and are individually importable (tree-shaken, §14/§15). Shared defaults: enter duration `600`, exit duration `400`, emphasis duration `500`, `distance` default `24` (px) where a preset does not state its own (`slide-out` 64, `float` 10, `shake` 8, `bounce` 12, `assemble` 24 — #121), `blur` default `8` (px), easing `smooth` unless stated. Unspecified distance keeps the pre-#121 compiled name/keyframes/cssText byte-identical; the compiled variables gain the `--an-distance` retune knob. `from`/`to` below are the preset's parameter defaults — all overridable per §3.1 Rule E.

**Enter / exit is not a silo — every preset works in both directions (§3.1 Rule M).** The tables below list each preset in its *natural* direction. Add `mode: "out"` to any enter preset and it becomes an exit; add `mode: "in"` to any exit preset and it becomes an entrance — with the matching duration default (out → 400 ms, in → 600 ms). The catalogue does not duplicate mirrored names: `zoom-in` with `mode: "out"` *is* the zoom-out exit, and `zoom-out` with `mode: "in"` *is* the zoom-in entrance. The same holds for `fade`, `blur`, and `wipe` (exact mirrors). Directional presets differ when reversed — `fade-up` reversed moves down while fading, `rise-out` moves up — so the catalogue keeps both, and `mode` adds the rest. Two further cases the parameters already cover: an entrance that starts *big* and settles is `{ preset: "zoom-in", scale: 1.15 }` (the `scale` parameter is the far endpoint, and accepts values on either side of 1); an exit that *grows* as it leaves is `{ preset: "zoom-out", scale: 1.15 }`. Emphasis and loop presets are direction-neutral and take no `mode` (passing one is a validation error, #120).

### 8.1 Enter (duration 600, easing smooth)

| Preset | Primitives (from → to) | Notes |
|---|---|---|
| `fade` | opacity `0 → 1` | |
| `fade-up` | opacity `0 → 1`; translate `{x: 0, y: distance} → {0, 0}` | flagship enter |
| `fade-down` | opacity `0 → 1`; translate `{x: 0, y: -distance} → {0, 0}` | |
| `fade-left` | opacity `0 → 1`; translate `{x: distance, y: 0} → {0, 0}` | enters from the right, moving left |
| `fade-right` | opacity `0 → 1`; translate `{x: -distance, y: 0} → {0, 0}` | enters from the left, moving right |
| `zoom-in` | opacity keyframes `0 → 1` by offset `0.5`, then held; scale keyframes `0.8 → 0.8 → 1` at offsets `0 / 0.5 / 1` | two beats (#69): the fade completes in the first half while the scale holds, then the scale grows in the second half while the element is fully visible. The beat boundary is in wall time (#94): the easing rides the keyframes (§4.3), so offset `0.5` is 50% of the run. The old single-clock version grew only ~0.9 px of its 6.4 px while opacity was ≥ 0.8 — the zoom read as a side effect of appearing. `scale` param, default `0.8` (was `0.9`: 20% on a 64 px sample is 13 px, all of it visible, vs 10% / 6 px, most of it while fading in) |
| `blur-in` | opacity keyframes `0 → 1` by offset `0.5`, then held; filter blur keyframes `blur → blur → 0` at offsets `0 / 0.5 / 1` | two beats (#69), same fix as `zoom-in`: the fade completes in the first half while the blur holds, then the blur sharpens in the second half while the element is fully visible. Same wall-time rule as `zoom-in` (#94, §4.3). The old version had only ~2 px of its 8 px blur left by the time opacity reached 0.8, and its pixel-change curve was indistinguishable from a plain `fade` |
| `wipe-in` | clip-path `inset(0 0 100% 0) → inset(0)` | reveals upward; `direction` param: `bottom` default, `top`/`left`/`right` map to the matching inset edge |
| `gradient-fade` | mask `{direction, softness, at:0} → {direction, softness, at:1}` | stationary soft travelling fade (#146) — the gradient counterpart of `wipe-in`; `direction` names travel (`bottom` default = top → bottom), `softness` default `0.35` (0–1). Exit removes behind a front travelling the same direction. Directional fades (`fade-up` etc.) stay opacity + translate |
| `page-turn` | tilt rotateY `-angle → 0` (left hinge) with the offset-1/3 stop at two-thirds of the angle; opacity keyframes `0 → 1` by offset `1/3`, then held | 3D page turn (#110), single-sided (no back face). `direction` param: `left` default (hinge at left edge, `mode: "out"` is rotateY `0 → -90`) / `right` (hinge at right edge, out is `0 → 90`); up/down invalid — fix `Use direction: "left" or "right".` Params: `angle` default `90` (−180–180), `perspective` default `1000` (> 0), `depth` default `0` (−2000–2000, far-endpoint translateZ). Hinge origin (`left center` / `right center`) is preset-declared; explicit `origin` (Rule N) overrides it. The target-effect module (`src/target.ts`, #143) owns the hinge-vs-explicit precedence. Out mode fades opacity `1 → 0` in the last third (Rule M mirror) |

### 8.2 Exit (duration 400, easing smooth)

| Preset | Primitives (from → to) | Notes |
|---|---|---|
| `fade-out` | opacity `1 → 0` | |
| `rise-out` | opacity `1 → 0`; translate `{0, 0} → {0, -distance}` | mirror of `fade-up` |
| `slide-out` | opacity `1 → 0`; translate `{0, 0} → {x, 0}` | `direction` param: `left` (`x: -distance`) / `right` (`x: distance`), default `left`; `distance` param default `64` (#121). Travel is distance + fade, not off-viewport — no layout jump |
| `zoom-out` | scale keyframes `1 → 0.8 → 0.8` at offsets `0 / 0.5 / 1`; opacity keyframes `1 → 1 → 0` at offsets `0 / 0.5 / 1` | two beats (#69), the mirror of `zoom-in`: the scale shrinks in the first half while fully visible, then the fade runs in the second half. Exactly `zoom-in` with `mode: "out"` (Rule M mirrors the keyframe offsets) |
| `blur-out` | filter blur keyframes `0 → blur → blur` at offsets `0 / 0.5 / 1`; opacity keyframes `1 → 1 → 0` at offsets `0 / 0.5 / 1` | two beats (#69), the mirror of `blur-in`: the blur runs in the first half while fully visible, then the fade runs in the second half. Exactly `blur-in` with `mode: "out"` |
| `wipe-out` | clip-path `inset(0) → inset(0 0 100% 0)` | hides upward; `direction` param, default `bottom` |

### 8.3 Emphasis (duration 500, easing smooth, iterations 1 unless stated)

| Preset | Primitives | Notes |
|---|---|---|
| `pulse` | scale keyframes `[1, 1.12, 1]` | iterations default `2`. 1.12, not 1.05 (#59): at 1.05 the swell is ~3 px on a 64 px sample and reads as nothing happening; 1.12 matches heartbeat's peak |
| `shake` | translate keyframes `[0, -8, 8, -6, 6, 0]` (px) | `direction` param (#115): `left` default / `right` shake horizontally (translate-x); `top` / `bottom` shake vertically (translate-y, same amplitudes and sign order). `distance` param (#121, default `8`) is the peak amplitude; inner stops scale at 0.75×. Unspecified keeps the horizontal form byte-identical |
| `bounce` | translate keyframes `[0, -12, 0]` (px) toward the edge | `direction` param (#116): `top` default (translate-y up); `bottom` down, `left` / `right` on translate-x. `distance` param (#121, default `12`) is the bounce amplitude toward the edge. Unspecified keeps the up form byte-identical |
| `wiggle` | rotate keyframes `[-6, 6, -4, 4, 0]` (deg) | ±6°, not ±3° (#59): at ±3° the sample's edges move under 2 px; ±6° moves them ~5 px — clearly visible without turning the wiggle into a wobble |
| `heartbeat` | scale keyframes `[1, 1.12, 1, 1.08, 1]` | two-beat feel; duration default `700` |

### 8.4 Loop (iterations infinite unless stated)

| Preset | Primitives | Defaults |
|---|---|---|
| `float` | translate-y `0 → -distance` (px), direction `alternate` | duration `3000`, easing `ease-in-out`; `distance` param default `10` (#121) |
| `spin` | rotate `0 → 360` (deg) | duration `2000`, easing `linear`. `direction` param (#116): `right` default = clockwise (`0 → 360`); `left` = anticlockwise (`0 → -360`). No `clockwise`/`anticlockwise` enum values; `top` / `bottom` invalid (`Use direction: "left" or "right".`). Unspecified keeps the clockwise form byte-identical |
| `marquee` | translate-x `0 → -50%` | duration `8000`, easing `linear`. **Author duplicates the content** so the -50% loop point is seamless (§17 Q11). No `distance` param — the travel is structural (half the duplicated strip), so `distance` is rejected (#121) |
| `ken-burns` | scale `1 → "scale"` (param, default `1.15`); translate `{0, 0} → {x: -8, y: -6}` (px), direction `alternate` | duration `12000`, easing `ease-in-out`. Image flagship. No `distance` param — the pan is a fixed diagonal paired with the zoom, so `distance` is rejected (#121) |

### 8.5 SVG

| Preset | Primitives | Defaults |
|---|---|---|
| `draw-in` | stroke-dashoffset `"length" → 0` | duration `1200`, easing `ease-in-out`. Target must be an `SVGGeometryElement` (§11) |
| `assemble` | stagger of `fade-up` over the target's element children | `gap` default `80`, `distance` default `24` forwarded to each child's `fade-up` (#121), each child with the sequence defaults. Composition, not a primitive — implemented as a sequence (§5), exposed as a preset name for convenience. Expands in both `animin()` and `sequence()`; an explicit `origin` forwards to the children (Rule N), `mode` is rejected (direction-neutral, #120) |

### 8.6 Catalogue rules

- A preset name is validated against the registry at config-validation time (§3.4); unknown names error with the closest match.
- **No mirrored names:** the catalogue never lists both directions of one motion as two presets. Direction is the `mode` field (§3.1 Rule M), not a name. A preset proposal that is only the mirror of an existing preset is rejected at review — add a `mode` example to the docs instead.
- Adding a preset is adding one data record + one demo entry + one docs entry. No core change. A preset that needs a new primitive is a core change and needs a spec amendment, not a quiet addition.
- The catalogue is published as data: `presets.json` generated from the same source as the TS definitions (§14.2). The JSON file and the TS registry can never drift, because one generates the other.

## 9. JS API

Minimal surface: `animin()`, `sequence()`, `coverflow()`, the registry functions, `validate()`, and `scan()`. Nothing beyond what §3–§7 needs.

### 9.1 `animin(target, config): Animation`

```ts
function animin(
  target: Element | Element[] | NodeListOf<Element> | string,
  config: AnimationConfig,
): Animation;
```

- `target` as a string is a CSS selector, resolved with `querySelectorAll` against `document`. A selector matching nothing fails with `ANIMIN_UNKNOWN_TARGET` (`field: "target"`, fix names the selector). An `Element[]` / `NodeList` may be empty — same error. A non-element, non-string target fails validation the same way.
- Behaviour: validate (throw first error, §3.4) → resolve targets → compile (§4.3) → apply triggers (§6) or play immediately for `load`/`manual`. Returns the **native WAAPI `Animation`** for a single target, or the first animation when several targets share one config (each target gets its own native `Animation`; the returned value is the first — multi-target playback control belongs to a sequence, §9.2).
- **Return-type decision [Proposal]:** return the native `Animation`, not a wrapper. Rationale: zero wrapper bytes (the size budget is the whole point), and the platform object already has `play/pause/reverse/cancel/finish`, `finished`, `playbackRate`, `currentTime`. The cost is that Animin cannot add methods to a single animation later without a wrapper — accepted, because cross-animation control lives on `Timeline` (§9.2). If a future version needs a wrapper, that is a breaking major-version decision, not a silent change.

### 9.2 `animin.sequence(steps, options?): Timeline`

```ts
function sequence(
  steps: Step[],
  options?: { mode?: "serial" | "parallel"; stagger?: StaggerConfig;
              target?: Element | string; trigger?: TriggerConfig },
): Timeline;

interface Timeline {
  play(): void; pause(): void; restart(): void; reverse(): void;
  cancel(): void; finish(): void;
  readonly totalDuration: number;            // ms, computed (§3.3 Rule L)
  readonly animations: Animation[];          // native animations, in step order
  readonly finished: Promise<void>;          // resolves when all steps finish
}
```

- `steps` use the `Step` shape from §3.3. `options.target` is the default target for steps that omit one. `options.trigger` is the sequence trigger (only the outermost trigger is honoured, §5.4).
- `Timeline` is the one custom object in the API — it has to exist, because the platform has no sequence object. It is kept minimal: playback controls delegate to the underlying native animations, in order (serial: `reverse()` reverses step order; parallel: all at once).
- **Resume vs replay (#66):** `play()` resumes from the pause point — a step whose currentTime has reached the end of its active interval is skipped (it stays at its end state), the in-flight step continues, later steps keep their schedule; on a fully finished timeline it is a no-op. `restart()` is the explicit from-the-top path: it rewinds every step (`currentTime = 0`, including finished ones) and plays. A click/event trigger re-fire restarts via `restart()` (§6).

### 9.3 Registry functions

```ts
function registerPreset(name: string, definition: PresetDefinition): void;
function registerEasing(name: string, value: string): void;
function preset(name: PresetName): PresetDefinition;   // throws ANIMIN_UNKNOWN_PRESET
function validate(config: unknown): { valid: boolean; errors: AniminError[] };
function scan(root?: Element | Document): void;         // §10.2
```

- `registerPreset` / `registerEasing` throw on a duplicate name (overwriting a built-in silently would make demos unreproducible). Names must match `/^[a-z][a-z0-9-]*$/`; anything else fails validation.
- `validate` is the pure entry point agents call before running anything (§14.4).

### 9.4 Runtime guarantees

- **No ticker.** The library never runs `requestAnimationFrame` / `setInterval` for animation. The only timers are the platform's own animation clock. (The in-view observer and event listeners are the only background work, and both disconnect when their animation is cancelled.)
- **No WAAPI → instant end state.** If `Element.prototype.animate` is missing, `animin()` applies the `to` state immediately (inline styles), resolves `finished` at once, and logs one `console.warn` per page load. Never a crash, never a half-animated element.
- **Cleanup.** `cancel()` removes the compiler's inline styles from the target (except CSS variables) and disconnects the trigger observer/listener. Re-running `animin()` on the same target is always safe.
- **Reduced motion is checked at run time** (§12), not at import time — a user toggling the OS setting mid-session gets the new behaviour on the next animation.

### 9.5 TypeScript types sketch

```ts
type PresetName = "fade" | "fade-up" | /* …all §8 names… */ | (string & {});
type EasingName = "linear" | "ease" | "ease-in" | "ease-out"
  | "ease-in-out" | "smooth" | "overshoot" | (string & {});
type Length = number | string;
interface PresetDefinition {
  name: string;
  effects: PrimitiveConfig[];
  defaults: { duration: number; easing: EasingName; [param: string]: unknown };
}
```

`(string & {})` keeps autocomplete for the known names while still accepting registered custom names — a standard trick, and the reason the JSON Schema (§3.5) lists only built-ins while runtime validation accepts registered ones.

### 9.6 `coverflow(container, options): CoverflowHandle` (3D perspective, #109)

Multi-card 3D layout over the `tilt` primitive (§4.1): the active card faces the viewer flat, side cards are pushed back in depth and rotated around the vertical axis. JS-only in v1 — no attribute/string form. The host owns carousel state and input (buttons, keyboard, click, routing, autoplay); Animin owns the motion. The helper adds no event listeners, is not a carousel component, and has no drag physics.

```ts
function coverflow(container: Element, options: CoverflowOptions): CoverflowHandle;

interface CoverflowOptions {
  active: number;        // centre card index, required
  angle?: number;        // rotateY degrees at offset ±1, default 45
  perspective?: number;  // px, default 1000
  spacing?: number;      // fraction of card width per offset step, default 0.55
  depth?: number;        // px back per offset step, default 140
  scale?: number;        // multiplier per offset step, default 0.88
  opacity?: number;      // multiplier per offset step, default 0.72
  visible?: number;      // max |offset| shown, default 3
  duration?: number;     // ms, default 600
  easing?: EasingName | string;  // default "smooth"
  reducedMotion?: "auto" | "instant" | "off";  // default "auto" (§12)
}

interface CoverflowHandle {
  readonly animations: Animation[];   // native, in card (DOM) order
  readonly finished: Promise<void>;   // resolves on settle (finish or cancel)
  readonly totalDuration: number;     // the transition duration, ms
  cancel(): void;                     // freeze cards at current positions
}
```

- **Layout maths (locked).** Children are cards in DOM order; offset = index − active. The host stacks/centres the cards with CSS layout; the helper only transforms them. Centre (offset 0): `rotateY(0)`, depth 0, scale 1, opacity 1 — flat. Side card at offset `o`: translateX `o × spacing × cardWidth` (cardWidth = the centre card's layout width), rotateY `−sign(o) × angle` capped at ±60°, depth `−|o| × depth` clamped to the tilt range (−2000 px), scale `scale^|o|`, opacity `opacity^|o|`. Stacking (`z-index`) decreases with |offset| so the centre overlaps its neighbours.
- **Hidden cards.** |offset| > `visible`: opacity 0, `pointer-events: none`, `aria-hidden="true"`. Only the centre card is tabbable (side cards get `tabindex="-1"` when focusable; the original tabindex is restored when a card becomes centre) — the host may override after the call.
- **Perspective (decided by prototype, #109).** Per-card `perspective()` in each card's transform (the tilt primitive's locked order), not container `perspective` + `preserve-3d`. The prototype rendered both variants in Chromium with identical card states: **0 differing pixels** and identical card rects (centre 200×240, ±1 120.1×196, ±2 100.4×151.7) — the variants coincide because the cards share the stage centre, so the perspective origins are the same point. Per-card therefore wins on the tie-breakers: it mutates no host layout, survives `overflow: hidden` on the stage (which forces `preserve-3d` flat), and reuses the one compiler instead of hand-built keyframes.
- **Re-call.** Calling again with a new `active` animates from the cards' current positions: the in-flight run is sampled at its eased progress and cancelled first, so a mid-flight change never snaps to a stale target. The first call fans out from the cards' natural (identity) positions. `cancel()` freezes cards at their sampled positions via inline styles — a layout helper's cancel never snaps cards back to their natural stack — and a later call animates from the freeze. The freeze is the target-effect module's (`src/target.ts`, #144): it decides the origin (tilt centre, or none for the flat layout), writes the frozen transform/opacity inline, and its idempotent restore — run by the next call, before the new run snapshots anything — puts the author's inline styles back. Coverflow keeps owning carousel state/input, re-call sampling, and centre-flat layout; it writes no transform/opacity inline itself.
- **Host-state mistakes never throw.** Out-of-range or fractional `active` clamps/rounds with one `console.warn`; an empty container is a no-op with one warning and an already-settled handle. Invalid options (unknown keys, out-of-range numbers, unknown easing) throw `AniminError` with field/expected/fix (§3.4).
- **Reduced motion (§12).** `auto` reads the OS preference per call; when set (or `reducedMotion: "instant"`), the layout is flat and static — no rotation, no depth, applied immediately — with the centre emphasised by opacity/scale only and always visible/operable. `off` always animates in 3D.

## 10. HTML-attribute + CSS surfaces

### 10.1 Recommendation for Q7 [Proposal]

**Attributes ship in v0.1.** Rationale: the no-build case (static pages, slideshow decks, CMS output) is a core audience, not an edge case; the attribute parser is a thin translation layer over the same validator + compiler (estimated well under 10% of the core budget); and the CDN distribution (§15) is pointless without it — a `<script src>` tag that requires JS calls afterwards is not a no-build story. Naming: **`data-animin-*`**.

### 10.2 Attribute surface

```html
<div data-animin="fade-up"
     data-animin-trigger="in-view"
     data-animin-duration="600"
     data-animin-delay="100"
     data-animin-easing="smooth"
     data-animin-distance="32"
     data-animin-stagger="80"
     data-animin-once="true">…</div>
```

- `data-animin="<preset>"` is required on an annotated element; it is the preset name (§8). For a custom (non-preset) animation, `data-animin="custom"` with `data-animin-effects` holding a JSON-encoded `PrimitiveConfig[]`. This is the documented escape hatch for one-off custom effects in markup — JSON in an attribute is ugly and untyped, so the JS API is the recommended path for custom effects, but the attribute form works and is supported.
- Attribute → config mapping is one-to-one with §3.1 field names, lowercased after the `data-animin-` prefix: `duration`, `delay`, `easing`, `origin`, `iterations`, `direction`, `fill`, `trigger`, `mode`, `interrupt`, `reduced-motion` (→ `reducedMotion`), `distance`, `angle`, `perspective`, `depth`, `softness`, `once`, `threshold`, `root-margin` (→ `rootMargin`), `reverse`, `name` (event trigger). Numbers parse as ms; `"true"`/`"false"` parse as booleans. An unparsable value is a validation error surfaced as a `console.warn` naming the element and attribute (attributes cannot throw — the page must keep rendering).
- `data-animin-stagger` / `data-animin-stagger-from` are grouping attributes, not config fields: `stagger` is not an `AnimationConfig` field (§3.1, §5.2), so these two never enter the config. The scanner groups elements sharing one config and one stagger value and offsets each element's delay in document order (re-sorted by `from`) — the same scheduling as a multi-target step (§5.2).
- **Activation:** `animin.scan(root = document)` wires every `[data-animin]` element under `root`. The CDN global build calls `scan()` automatically on `DOMContentLoaded`; the ESM build does not auto-scan (explicit is better in bundled apps — the author calls `scan()` once). Re-scanning is safe: already-wired elements are skipped (marked with `data-animin-wired`).
- **Equivalence rule (tested, §16):** an attribute set and the JS config with the same fields must compile to the identical keyframe set and name (§4.3). The attribute surface is a spelling of the config, not a second implementation. A drift between them is a bug.
- **Sequence string (§10.4):** a `data-animin` value carrying operators/options (`+`, `|`, parentheses, `key:value`, flags) is not a preset name — it parses as a sequence string. A plain single preset name keeps the legacy behaviour above, forever; `data-animin="custom"` and `.an-<preset>` classes are untouched.

### 10.3 CSS surface

- **Preset classes:** `.an-<preset>` (e.g. `.an-fade-up`) applies the preset with defaults, using the generated `@keyframes` rule (§4.3 declarative path). Classes are the escape hatch for authors who live in stylesheets; they compose with the timing variables (`--an-duration` etc.) for retuning. The generated class rule carries the compiled `transform-origin` when one is set (`.an-page-turn` hinges at the left edge, #118 — an author's inline `transform-origin` still wins), and transform presets get an SVG-scoped rule with the §11 `transform-box: fill-box` origin so the class spelling matches the JS/attribute spellings on SVG targets too. Both origins are the target-effect module's decision (`src/target.ts`, #143), read by the class rule — never a second copy of the rule.
- **Plain CSS variables:** any author stylesheet may set `--an-*` variables (§4.2) on an element; the next run of its animation picks them up. This is how themes and media queries retune motion without touching JS.
- **Draw-in exception:** `stroke-dashoffset` (§11) cannot run through the pure-CSS path (it needs a runtime length), so `.an-draw-in` and `data-animin="draw-in"` are handled by the scanner via `animin()` (§4.3). An author using the raw class without the scanner gets no animation and a `console.warn` on scan-less pages is impossible — so the docs state plainly: `draw-in` requires the JS runtime; the class alone is inert.

### 10.4 Sequence string

One string in `data-animin` declares a whole sequence — parallel and serial animations with their options — instead of one preset plus a spray of `data-animin-*` attributes. Attribute-only in v1: there is no JS API string form (`animin(el, "(...)")` is a possible follow-up), no new `data-animin-*` attributes, and no JSON-schema change.

```html
<div data-animin="(wipe-in dir:u dur:2s eas:s ent + zoom-in dur:4s) | fade-out dur:4s del:1s"></div>
```

Reads as: wipe in over 2s (smooth, entering) in parallel with zoom-in over 4s — then fade-out over 4s, starting 1s after the group finishes.

- **Grammar:** `sequence := group ("|" group)*`; `group := term ("+" term)*`; `term := animation | "(" sequence ")"`; `animation := preset-name (option | flag)*`. Whitespace is free around operators and tokens. `+` = parallel (terms start together at the group's start); `|` = series (the next group starts when the previous finishes); parentheses group a sequence as one term. Options/flags may appear in any order after the preset name. Preset names are the 27 catalogue names (§8); anything else is a parse error.
- **Timing:** one animation's run length is `delay + duration` (delay relative to its group's start); a parallel group's length is the max of its terms; a serial sequence's length is the sum of its groups. A `del:` on a serial term delays it relative to its own group's start — after the previous group finished. The string compiles to the same `SequenceConfig`/Timeline the JS API builds (one compiler, §10.2 equivalence), via a hand-written recursive-descent parser in `src/scan.ts`.
- **Options (v1, minimal):** `dur:` / `del:` — time (`2s`, `500ms`, bare number = ms); `eas:` — short code (`l` linear, `e` ease, `ei` ease-in, `eo` ease-out, `eio` ease-in-out, `s` smooth, `o` overshoot) or full name, registered custom easings by full name, raw `cubic-bezier(...)`/`steps(...)` not accepted; `dir:` — `u`/`d`/`l`/`r` or full word, mapping to the preset direction edge (only where the preset takes one); `dist:` — px (bare number = px, `px` suffix allowed, only where the preset takes `distance`); `ang:` — degrees (bare number or `deg` suffix, −180–180, only where the preset takes `angle` — `page-turn`); `per:` — perspective px (bare or `px`, > 0, `page-turn`); `dep:` — depth px (bare or `px`, −2000–2000, `page-turn`), e.g. `page-turn dir:l ang:90 dur:800ms`; `soft:` — softness 0–1 (bare number, only where the preset takes `softness` — `gradient-fade`), e.g. `gradient-fade dir:d soft:0.5`. Flags: `ent` = mode in, `out` = mode out; no flag = the preset's natural direction (Rule M inversion applies). `in` is not a flag. A duplicate key/flag on one animation is a parse error.
- **Coexistence:** when a sequence string is present, `data-animin-*` animation fields are ignored (one `console.warn` naming them) — the string is the whole declaration. Trigger params (`trigger`, `once`, `threshold`, `rootMargin`, `reverse`, `name`, `target`) still apply: they say *when* it runs, not *what* runs. No trigger means `load`.
- **Errors (§10.2 — attributes never throw):** any parse error (unknown preset/key/easing/direction, bad time/distance/angle/perspective/depth, out-of-range 3D option, duplicate key, unbalanced parenthesis, empty group, an option the preset does not take) → `console.warn` naming the element and the offending token, element left unwired. Whole-string fail: one bad token ignores the entire attribute — never run half the declared sequence. A suggestion is offered only for an exact-prefix/edit-distance-1 near miss with exactly one candidate.
- **Out of v1 (explicit):** stagger/`gap:`, origin/`org:`, repetition (`inf`/`xN` — preset iteration defaults apply), triggers inside the string, JS API strings, custom effects (`custom` stays the path).

## 11. SVG handling

- **Transform origin (locked):** for SVG targets, the compiler sets `transform-box: fill-box` and `transform-origin: center` on the target (inline style) whenever a transform primitive (`translate`/`scale`/`rotate`) is used, unless the config sets `origin` explicitly (§3.1 Rule N). For HTML targets it sets `transform-origin` only when `origin` is given (HTML defaults are already sane). The target-effect module (`src/target.ts`, #143) is the single source for this rule across the WAAPI and CSS paths: it decides the origin — precedence explicit Rule N > preset hinge (page-turn) > tilt centre > SVG fill-box centre > HTML default — sets it inline on the WAAPI path, and the generated class rule reads the same decision (§10.3), so the spellings can never drift. `origin` accepts any CSS `transform-origin` value; an invalid value fails validation. Rationale: SVG's default transform origin is the viewport origin, so an uncorrected `scale` on a `<path>` scales it away from the canvas corner — the classic SVG animation foot-gun. The library owns this; the author never thinks about it.
- **Draw-in math:** `draw-in` requires an `SVGGeometryElement` (`path`, `circle`, `rect`, `line`, `polyline`, `polygon`, `ellipse`). At compile time the runtime calls `getTotalLength()`; `stroke-dasharray` is set to that length and `stroke-dashoffset` animates `length → 0`. The target-effect module (`src/target.ts`, #143) owns the measurement: once per target per run, `stroke-dashoffset` only, restored on cleanup. If the target is not a geometry element (e.g. a `<g>` or a `<div>`), validation fails: `ANIMIN_UNSUPPORTED`, `field: "target"`, fix: "draw-in needs a path, circle, rect, or other SVG geometry element. Apply it to the shape itself, or use assemble on the group." For a `<g>`, the author uses `assemble` instead.
- **Assemble semantics:** `assemble` targets a container (`<g>`, `<svg>`, or any element). Its children are the target's *element* children in document order; each child gets `fade-up` with the sequence stagger (§5.2, gap default 80). Non-element children are skipped. A container with no element children plays nothing and logs a `console.warn` (not an error — the markup may be populated later). An `assemble` step inside a `sequence()` expands the same way: the step's slot is the full expansion (`(n−1) × gap + child duration`), and the Timeline's `totalDuration` counts it (Rule L). An explicit `origin` and `distance` (#121, default 24) on the assemble config forward to the children; `mode` is rejected (#120) — assemble is direction-neutral and its children always fade up.
- **Tilt on SVG (locked, #108):** tilt is HTML-first. On an SVG target the 3D transform is dropped and only `opacity` animates, with one `console.warn` per page load — the library never invents SVG 3D semantics. Declarative SVG tilt routes through WAAPI so the same degradation applies.
- **Presentation attributes vs CSS:** the compiler writes transforms via CSS, never via the SVG `transform` attribute — so a CSS `transform` already on the element is overwritten for the animation's duration and restored on `cancel()` (the compiler snapshots the pre-existing inline `transform`/`opacity`/`filter`/`clip-path` and restores them).

## 12. Reduced motion

Checked at run time via `matchMedia("(prefers-reduced-motion: reduce)")`.

| `reducedMotion` value | Behaviour when the user prefers reduced motion |
|---|---|
| `auto` (default) | Drop all primitives except `opacity`; force `duration = min(duration, 200)`; force `iterations = 1`. Loops render their end state statically. In-view triggers still gate on visibility — the element appears (faded in, ≤ 200 ms) when it enters view, it just does not travel. |
| `opacity` | Same as `auto`. (Two spellings for the same rule, so authors can be explicit.) |
| `instant` | Jump to the end state immediately — no animation at all, no fade. Triggers still gate: an in-view element appears in its end state when it enters view. |
| `off` | Ignore the preference entirely; animate as configured. Documented as discouraged — only for motion that *is* the content (e.g. a loading spinner whose absence would confuse). |

Tilt rotation/depth drop under `auto`/`opacity` like every non-opacity primitive (#108), so `page-turn` degrades to a fade with no rotation (#110). Coverflow (§9.6) reads the preference itself: flat static layout, centre emphasised by opacity/scale only, no rotation/depth, active card always visible/operable (#109).
Rules: the preference is read per animation run (a mid-session OS toggle applies to the next run, §9.4). The compiler — not each preset — applies the degradation, so a custom effect and a built-in preset degrade identically. The degradation's timing half lives in the timing module (`src/timing.ts`, #138): `degraded(config, mode)` is the single implementation of the §12 table's duration/iterations/direction/fill rules — the compiler calls it, then applies only the keyframe half (instant: [identity, end] stops; auto/opacity: opacity primitives only). The demo page has a reduced-motion toggle (§16) so the degradation can be seen without changing OS settings.

## 13. Size budget + harness

- **Budget [Decided]: core ≤ 20 kB gzipped = 20480 bytes.** Extended 2026-12-12 by Samir's decision for the mask primitive + gradient-fade (#146, measured 19,930 B), from 19,456 B. Previously extended 2026-12-08 by Samir's decision for 3D perspective (tilt/coverflow/page-turn, #108–#110), from 15,360 B. Raised 2026-12-03 from 10,240 B by Samir's decision: step 5 (playback + composition) measured 9,460 B — 92% of the 10 kB budget — leaving 780 B for triggers, SVG, reduced motion, presets, and the attribute scanner, which cannot fit; 15 kB is still an order of magnitude smaller than any competitor core. (Previously raised 2026-12-03 from 5,120 B for the same reason: step 2 alone measured 4,879 B — 95% of the old budget.) "Core" is everything `import { animin } from "@samirdamle/animin"` pulls in: config schema + validation, compiler, primitives, composition, triggers, easing registry, target resolution, SVG normalisation, reduced motion, preset registry, and the attribute scanner. The preset *catalogue data* is excluded (separate entry, tree-shaken — §15); the JSON Schema file is excluded (not code).
- **Measurement (locked — define it once, never re-argue it):**

```sh
pnpm build:core    # esbuild src/index.ts --bundle --minify --format=esm --outfile=dist/animin.min.js
gzip -9 -c dist/animin.min.js | wc -c    # must be ≤ 20480
pnpm size          # prints the total + per-module breakdown (esbuild metafile)
```

- **Per-module accounting:** `scripts/size.mjs` reads the esbuild metafile and prints each module's gzipped contribution. No per-module hard cap in v0.1 — but a PR that grows any single module by > 10% must carry a size note in its description, and the total is the gate.
- **CI enforcement:** the size check runs on every PR (GitHub Actions, Node 20). It fails the PR if the total exceeds 20480 bytes. Raising the budget is a spec change: it needs Samir's decision and an update to this section, never a quiet edit to the check.
- **Published figures:** the README, `docs/prd/spec.md`, and the demo hero all show the measured core size, refreshed from `pnpm size` after every update. A stale size figure is a bug (standing rule, as with nano-charts).
- **Honest comparison table** (carried in the README and the demo; measured 2026-12-04 with `scripts/compare.mjs`, which re-measures from the published npm tarballs — `pnpm compare:check` fails CI if the table goes stale. **Do not invent competitor byte sizes**):

| Library | Version | Core file measured | Minified (bytes) | Gzipped (bytes) | Measured on | Method |
|---|---|---|---|---|---|---|
| `@samirdamle/animin` | 0.1.0 | `dist/animin.min.js` | 57688 | 19930 | 2026-12-12 | minify + gzip -9, core entry only |
| GSAP | 3.15.1 | `index.js` | 71451 | 27815 | 2026-12-04 | same method, from the published npm tarball |
| Motion | 15.0.1 | `dist/es/index.mjs` | 203236 | 72604 | 2026-12-04 | same method, from the published npm tarball |
| Anime.js | 5.0.0 | `./dist/modules/index.js` | 136426 | 47973 | 2026-12-04 | same method, from the published npm tarball |

  Bundle boundaries (what each "core entry" is — the entry file is the claim): GSAP's entry is the standard core + CSSPlugin bundle (plugins such as ScrollTrigger are separate files, not included). Motion's entry re-exports `framer-motion/dom` (the DOM engine — verified: no React string in the bundle; the `./mini` reduced build is not the core entry). Anime.js v5's main entry aggregates all built-in modules (timeline, draggable, scroll observer, text, svg, spring); v5 ships no smaller core entry. Full per-row notes live in `docs/comparison.json`, the single source of truth the tables are checked against.

  Measurement rules: same day, same method (minify + gzip -9), core entry only (no presets, no plugins, no framework bindings), taken from the published npm tarball — never from a dev build or a CDN bundle with extra wrappers. If a competitor has no separable core entry, that is stated in the table instead of a number.

## 14. AI-agent ergonomics

- **14.1 JSON Schema publication.** `schema/animin.schema.json` ships in the repo and in the npm package, and is referenced from the README. It validates `AnimationConfig` and `SequenceConfig` (§3.5). Agents validate before they run; `animin.validate()` (§9.3) is the runtime equivalent.
- **14.2 Single source of truth.** The TypeScript types generate the JSON Schema and `presets.json`; nothing is hand-written twice. The generation runs in `pnpm build` and CI fails if the generated files are stale. The catalogue and the schema can never drift, because one generates the other.
- **14.3 Determinism rules.** Same config + same DOM → same compiled keyframes, same keyframe name (§4.3), same timing. No counters, no `Math.random`, no time-of-day dependence anywhere in the compiler. Two runs of the same timeline JSON on the same markup produce byte-identical generated CSS.
- **14.4 Error format.** Every failure is an `AniminError` (§3.4): `{ code, field, received, expected, fix }`, one-line message, field named, fix concrete. `validate()` returns the same objects without throwing, so an agent can check-then-run in a loop.
- **14.5 Docs for agents.** Every preset's docs page shows, side by side: the config, its CSS-variable form, and its rendered result. The preset catalogue as data (`presets.json`) carries each preset's parameters, defaults, and a one-line description — an agent can read the whole catalogue without rendering a page.
- **14.6 Acceptance test (from the brief §12).** An agent that has only read the docs must be able to generate a 60-second animated explainer — SVG diagram builds, image treatments, text reveals, timed to a voiceover — that plays correctly the first time. This test is run by hand before v0.1 ships; if the agent needs a human to fix its output, the docs (or the schema) are wrong, not the agent.

## 15. Packaging + distribution

- **Module format [Decided]: ESM-only for v0.1.** `package.json`: `"type": "module"`. No CJS build; CJS only if users ask (brief §14 Q5, decided).
- **Exports map:**

```json
{
  ".": { "types": "./dist/index.d.ts", "import": "./dist/animin.js" },
  "./presets": { "types": "./dist/presets.d.ts", "import": "./dist/presets.js" },
  "./schema.json": "./schema/animin.schema.json",
  "./style.css": "./dist/animin.css"
}
```

- **Tree-shaking constraints:** `"sideEffects": false` (the generated `<style>` injection is a runtime side effect, not a module side effect — it happens on first `scan()`/compile call, never at import time). Importing one preset from `./presets` must not pull in the catalogue: each preset is its own module re-exported from the entry. CI checks this with a probe bundle: `import { fadeUp } from "@samirdamle/animin/presets"` bundled + gzipped must be < core + one preset.
- **Types:** TypeScript types shipped in the package, generated from source (`tsc --declaration`). No `@types/` package.
- **CDN:** jsDelivr + unpkg serve `dist/animin.global.js` — an IIFE build exposing the `animin` global, auto-calling `scan()` on `DOMContentLoaded`. This is a *dist artifact for the no-build case*, not a CJS build: same ESM source, different wrapper. The README's no-build snippet uses it.
- **Versioning:** semver; changesets for the changelog (consistent with nano-charts). Publishing is manual from Samir's Mac until CI publishing is proven — same flow as nano-charts (do not re-open that decision here).
- **Files shipped:** `dist/`, `schema/`, `README.md`, `LICENSE`. Nothing else.
- **Dev tooling [Proposal]: esbuild for bundling, vitest for tests, Node 20 in CI.** Rationale: esbuild is the smallest, fastest tool that does minify + metafile (needed for §13); vitest matches the other projects' test setup. See §17 Q12.

## 16. Demo + tests

### 16.1 Demo page (deployed like the other projects' demos)

- **Playground:** a config editor (JSON) → live preview on a sample element → copyable JSON + equivalent HTML-attribute form. The fastest path from "I have an idea" to "it moves".
- **Preset gallery:** all 27 presets, each with a trigger button, its default parameters, and its config shown beside it. Every preset must be visible and working here before v0.1 ships.
- **Timeline example:** a 60-second explainer sequence (SVG diagram build + captions + image treatment) — the same artefact as the §14.6 acceptance test, playable on the page.
- **SVG example:** a diagram that draws itself in (`draw-in`) and assembles (`assemble`).
- **Image story:** a ken-burns-led photo sequence.
- **Size badge:** live core size from the build (§13), in the hero. A stale badge is a bug.
- **Reduced-motion toggle:** flips the demo into reduced-motion mode without changing OS settings, so the §12 degradation can be inspected.

### 16.2 Test strategy (vitest + jsdom)

Pinned by tests: config validation — every error path in §3.4 (each rule gets a test asserting `field`, `expected`, and `fix`); compiler output — compiled keyframe data for a given config (assert on the keyframe objects, not on generated CSS text); preset validity — every §8 preset resolves to valid primitives with in-range parameters; sequence timing math — total duration for serial/parallel/stagger/`at` cases; trigger wiring — observer/event callbacks invoked with mocked `IntersectionObserver`; reduced motion — `matchMedia` mocked, degradation rules from §12 asserted; attribute↔JS equivalence — same config in both spellings compiles to the identical keyframe set and name (§10.2); size — the §13 check runs in CI and fails the PR over budget.

**Not pinned by tests — Samir's eye on the live demo:** paint, smoothness, timing feel, whether an effect reads clearly, SVG transform-origin rendering, mobile behaviour, and the §14.6 agent test. jsdom pins wiring, not paint — a green suite never means "it looks right".

## 17. Open questions

- **Q7 — HTML attributes in v0.1? [Proposal: yes, `data-animin-*`.]** Decided in §10.1 with rationale (no-build audience, small cost, CDN depends on it). If Samir disagrees, the attribute surface drops to v0.2 and the CDN build ships without auto-scan — the JS API and the rest of the spec are unaffected.
- **Q8 — Framework bindings? [Proposal: explicitly out of scope for v0.1; separate package later.]** Rationale: the core must prove itself framework-free first; a React/Vue/Svelte wrapper is a thin layer over `animin()` + `sequence()` and can follow as `@samirdamle/animin-react` (etc.) in v0.2+. Keeping bindings out of this repo's v0.1 keeps the size budget honest — a binding in the core package would be dead weight for vanilla users.
- **Q9 — Hover-intent delay? [Proposal: none in v0.1.]** `hover` fires on `pointerenter` immediately. If the demo shows twitchy hover behaviour, an intent delay (e.g. 80 ms) is a v0.2 addition — it is a small, backwards-compatible param.
- **Q10 — Keyframe hash algorithm? [Proposal: FNV-1a 32-bit, first 6 hex chars.]** Cheap to implement (~10 lines), good distribution, and the 24-bit collision space is fine for a catalogue of tens of keyframe sets; the `-2` suffix rule (§4.3) covers the residual risk. Alternative was djb2 — no material difference; FNV-1a is the better-known choice.
- **Q11 — Marquee content duplication? [Proposal: the author duplicates; the library never clones nodes.]** Cloning would duplicate element IDs and drop event listeners — a correctness hazard for a visual convenience. The docs show the duplication pattern once, with a copyable example.
- **Q12 — Build tool? [Proposal: esbuild.]** Smallest, fastest, and its metafile is what §13's per-module accounting needs. If Samir prefers rollup for consistency with another project, the swap is contained to `scripts/` + `package.json` — no source change.
- **Q13 — Release flow? [Proposal: changesets, manual publish from Samir's Mac.]** Consistent with nano-charts, including the manual-publish decision. CI publishing is a separate proposal, not smuggled in here.

## 18. Build order (issues-ready steps)

Each step is one issue → branch → code → PR for review (SOP). Order matters: each step's tests must pass before the next starts.

1. **Scaffold** — package (`@samirdamle/animin`, ESM, types), tsconfig, esbuild build, vitest, size harness (`pnpm size`), CI (test + size gate), repo docs skeleton.
2. **Config schema + validation** — §3: types, `validate()`, `AniminError`, JSON Schema generation (§14.2).
3. **Compiler** — §4.3: keyframe compilation, CSS variables, keyframe cache/dedup + deterministic naming, WAAPI path, declarative CSS path.
4. **Primitives** — §4.1: the seven atoms + easing registry (§7).
5. **Playback + composition** — §5 + §9.2: `sequence()`, `Timeline`, stagger, interruption/reversal rules.
6. **Triggers** — §6: all seven trigger types.
7. **SVG handling** — §11: transform-origin normalisation, `draw-in` math, `assemble`.
8. **Reduced motion** — §12.
9. **Preset catalogue** — §8: the 27 presets as data + registry + per-preset tree-shaking entries + `presets.json` generation.
10. **Attribute + CSS surfaces** — §10: `scan()`, `data-animin-*` parsing, `.an-*` classes, equivalence tests.
11. **Demo page** — §16.1: playground, gallery, timeline example, SVG + image examples, size badge, reduced-motion toggle.
12. **Docs + measurement** — README (with the §13 comparison table measured, not claimed), preset docs pages, agent docs; run the §14.6 acceptance test by hand.
13. **v0.1 release** — changesets, version, publish from Samir's Mac (§15), announce.
