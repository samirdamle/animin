// Config validation (spec §3, §3.4, §9.3).
//
// `validate()` is pure and never throws: it collects every error it can
// find, each naming the field and the fix (spec §3.4). `totalDuration()`
// computes a sequence's total duration (spec §3.3 Rule L) — the timing
// math the compiler (step 3) and the Timeline (step 5) both need, so it
// lives here, next to the rules it implements.
//
// Field paths follow the spec's example (§3.4): top-level fields are
// bare ("duration", "preset"), nested fields are JSON paths
// ("steps[0].config.duration", "effects[0].name").
//
// Size note (spec §13): this file is the biggest core module, so it is
// written table-driven on purpose — one generic field check, one generic
// value check, and small spec tables for triggers and primitive values.
// Every message string earns its bytes: `expected`/`fix` are the product
// agents read (§14.4), but no string is longer than it needs to be.
//
// Decisions the spec left open, made here (see the PR body):
// - Rule A: when `effects` wins, the preset (name and parameters) is
//   ignored entirely — no error, including no unknown-preset error.
// - `effects: []` counts as absent (no effects); `effects: "x"` errors.
// - The `direction` name overlap (timing field vs wipe/slide-out preset
//   parameter, spec §8) is resolved by value: timing values
//   (normal/reverse/...) are the timing field; edge values
//   (top/bottom/left/right) are the preset parameter. The sets are
//   disjoint, so there is no ambiguity.
// - A nested config (any step's config, or a nested sequence) carrying
//   its own `trigger` property fails validation (spec §5.4, applied to
//   all nested configs via own-property presence).
// - `totalDuration()` assumes a valid config; on unparseable timing it
//   falls back to defaults rather than throwing.
import { AniminError, closestMatch } from "./errors";
import {
  BUILTIN_EASING_NAMES,
  CUBIC_BEZIER_RE,
  isRegisteredEasing,
  STEPS_RE,
} from "./easings";
import { PRESET_META, PRESET_NAMES } from "./preset-meta";
import type {
  AniminErrorCode,
  AnimationConfig,
  PrimitiveConfig,
  SequenceConfig,
  ValidationResult,
} from "./types";

const TIME_MAX = 60000;
const TIME_RANGE = `a number of ms, 0–${TIME_MAX}`;

// AnimationConfig fields (spec §3.1) — exported for the trigger
// module (§6), which needs to tell a config field from a preset
// parameter when merging per-run event overrides.
export const ANIMATION_FIELDS = [
  "preset", "effects", "duration", "delay", "easing", "origin", "iterations",
  "direction", "fill", "trigger", "mode", "interrupt", "reducedMotion", "target",
];
const PRIMITIVE_FIELDS = ["name", "from", "to", "keyframes"];
const SEQUENCE_FIELDS = ["steps", "mode", "stagger", "trigger"];
const STEP_FIELDS = ["target", "config", "at"];
const STAGGER_FIELDS = ["gap", "from"];
const TIMING_DIRECTIONS = ["normal", "reverse", "alternate", "alternate-reverse"];
const TRIGGER_TYPES = ["load", "in-view", "hover", "focus", "click", "event", "manual"];
const TRIGGER_PARAMS: Record<string, string[]> = {
  load: [],
  "in-view": ["threshold", "rootMargin", "once"],
  hover: ["reverse"],
  focus: ["reverse"],
  click: [],
  event: ["name", "target"],
  manual: [],
};
const PRIMITIVE_NAMES = [
  "opacity", "translate", "scale", "rotate", "filter", "clip-path", "stroke-dashoffset", "tilt",
];
const EDGES4 = ["top", "bottom", "left", "right"];
const EDGES2 = ["left", "right"];
const RANGE01 = "a number, 0–1";
const INSET_EX = '"inset(0 0 100% 0)"';
const ANGLE_RE = /^-?\d+(?:\.\d+)?(?:deg|rad|grad|turn)$/;
const TIME_RE = /^(\d+(?:\.\d+)?)(ms|s)$/;
const LENGTH_RE = /^-?\d+(?:\.\d+)?(px|%|em|rem|vw|vh|vmin|vmax|ch|ex|cm|mm|in|pt|pc|q|lh|rlh)$/;

type Rec = Record<string, unknown>;

const isRecord = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

/** Join a field path: the root is bare ("duration"), children are dotted. */
const j = (p: string, k: string): string => (p ? `${p}.${k}` : k);

function leaf(path: string): string {
  const m = path.match(/([a-zA-Z]+)(?:\[.*)?$/);
  return m ? m[1] : path;
}

/** `"a", "b"` — the quoted form enum errors use. */
const quoted = (list: readonly string[]): string =>
  list.map((x) => `"${x}"`).join(", ");

function fail(
  errors: AniminError[],
  field: string,
  received: unknown,
  expected: string,
  fix: string,
  problem?: string,
  code: AniminErrorCode = "ANIMIN_INVALID_CONFIG",
): void {
  errors.push(new AniminError({ code, field, received, expected, fix, problem }));
}

/** If `key` is present and fails `ok`, report it. The workhorse. */
function chk(
  obj: Rec,
  key: string,
  path: string,
  errors: AniminError[],
  ok: (v: unknown) => boolean,
  expected: string,
  fix: string,
): void {
  if (key in obj) chkv(obj[key], j(path, key), errors, ok, expected, fix);
}

/** `chk` for a bare value (preset params, primitive values). */
function chkv(
  value: unknown,
  field: string,
  errors: AniminError[],
  ok: (v: unknown) => boolean,
  expected: string,
  fix: string,
): void {
  if (!ok(value)) fail(errors, field, value, expected, fix);
}

function checkUnknownFields(
  obj: Rec,
  allowed: readonly string[],
  path: string,
  errors: AniminError[],
): void {
  for (const key of Object.keys(obj)) {
    if (allowed.includes(key)) continue;
    const suggestion = closestMatch(key, allowed);
    fail(
      errors,
      j(path, key),
      obj[key],
      `one of: ${allowed.join(", ")}`,
      suggestion ? `Did you mean "${suggestion}"?` : `Remove "${key}".`,
    );
  }
}

/**
 * Parse a time value to ms; null when unparsable (Rule B). Exported for
 * the compiler (spec §4.3): timing resolution must be the same function
 * the validator uses, not a copy.
 */
export function parseTime(v: unknown): number | null {
  if (isNum(v)) return v;
  if (isStr(v)) {
    const m = TIME_RE.exec(v.trim());
    if (m) return m[2] === "s" ? Number(m[1]) * 1000 : Number(m[1]);
  }
  return null;
}

const isTime = (v: unknown): boolean => {
  const ms = parseTime(v);
  return ms !== null && ms >= 0 && ms <= TIME_MAX;
};

/** A CSS length (Rule H): a finite number (px), "0", a length string, or calc(...). */
function isLength(v: unknown, nonNeg = false): boolean {
  if (isNum(v)) return !nonNeg || v >= 0;
  if (!isStr(v)) return false;
  const s = v.trim();
  if (s === "0") return true;
  if (nonNeg && s.startsWith("-")) return false;
  if (s.startsWith("calc(") && s.endsWith(")")) return true;
  return LENGTH_RE.test(s);
}

function checkTarget(obj: Rec, path: string, errors: AniminError[]): void {
  chk(
    obj, "target", path, errors,
    (v) => isStr(v) || (Array.isArray(v) && v.every(isStr)),
    "a selector or selector array",
    `Use target: ".hero".`,
  );
}

function checkEasing(obj: Rec, path: string, errors: AniminError[]): void {
  if (!("easing" in obj)) return;
  const v = obj.easing;
  if (!isStr(v)) {
    fail(errors, j(path, "easing"), v, "an easing", `Use easing: "smooth".`);
    return;
  }
  if (
    (BUILTIN_EASING_NAMES as readonly string[]).includes(v) ||
    isRegisteredEasing(v) ||
    CUBIC_BEZIER_RE.test(v) ||
    STEPS_RE.test(v)
  ) {
    return;
  }
  const suggestion = closestMatch(v, BUILTIN_EASING_NAMES as readonly string[]);
  fail(
    errors,
    j(path, "easing"),
    v,
    "an easing name or cubic-bezier()/steps() value",
    suggestion ? `Did you mean easing: "${suggestion}"?` : `Use easing: "smooth".`,
  );
}

function checkEnum(
  obj: Rec,
  key: string,
  values: readonly string[],
  path: string,
  errors: AniminError[],
): void {
  chk(
    obj, key, path, errors,
    (v) => isStr(v) && values.includes(v),
    `one of: ${quoted(values)}`,
    `Use ${key}: "${values[0]}".`,
  );
}

/** Validate a preset parameter value by kind (Rule E). */
function checkParam(
  kind: string,
  value: unknown,
  path: string,
  errors: AniminError[],
): void {
  const c = VALUE_CHECK[kind];
  if (c) chkv(value, path, errors, c[0], c[1], `Use ${leaf(path)}: ${c[2]}.`);
}

// One value-check vocabulary, shared by preset params (Rule E) and
// primitive object shapes (§4.1): [predicate, expected, example].
const VALUE_CHECK: Record<string, [(v: unknown) => boolean, string, string]> = {
  len: [(v) => isLength(v), "a CSS length", "24"],
  nnl: [(v) => isLength(v, true), "a CSS length ≥ 0", "8"],
  pos: [(v) => isNum(v) && v > 0, "a number > 0", "0.9"],
  time: [isTime, TIME_RANGE, "80"],
  e4: [(v) => isStr(v) && EDGES4.includes(v), `one of: ${quoted(EDGES4)}`, '"bottom"'],
  e2: [(v) => isStr(v) && EDGES2.includes(v), `one of: ${quoted(EDGES2)}`, '"left"'],
  num0: [(v) => isNum(v) && v >= 0, "a number ≥ 0", "1"],
  // Tilt fields (#108): angles, perspective, depth.
  ang: [(v) => isNum(v) && v >= -180 && v <= 180, "a number of degrees, -180–180", "-45"],
  per: [(v) => isNum(v) && v > 0, "a number of px > 0", "1000"],
  dep: [(v) => isNum(v) && v >= -2000 && v <= 2000, "a number of px, -2000–2000", "-140"],
};

/** Trigger parameter specs: [predicate, expected, fix] per parameter. */
const TRIG_PARAM: Record<string, [(v: unknown) => boolean, string, string]> = {
  threshold: [(v) => isNum(v) && v >= 0 && v <= 1, RANGE01, "Use threshold: 0.2."],
  rootMargin: [isStr, "a CSS margin string", `Use rootMargin: "0px".`],
  once: [isBool, "a boolean", "Use once: true."],
  reverse: [isBool, "a boolean", "Use reverse: true."],
  name: [(v) => isStr(v) && v !== "", "a non-empty event name string", `Use name: "my-event".`],
  target: [(v) => v === "self" || v === "document", `one of: "self", "document"`, `Use target: "self".`],
};

/** Validate a trigger config (spec §6). */
function validateTrigger(t: unknown, path: string, errors: AniminError[]): void {
  if (!isRecord(t)) {
    fail(errors, path, t, "a trigger object", `Use trigger: { type: "load" }.`);
    return;
  }
  if (!isStr(t.type) || !TRIGGER_TYPES.includes(t.type)) {
    fail(errors, j(path, "type"), t.type, `one of: ${quoted(TRIGGER_TYPES)}`, `Use type: "load".`);
    return;
  }
  checkUnknownFields(t, ["type", ...TRIGGER_PARAMS[t.type]], path, errors);
  for (const key of TRIGGER_PARAMS[t.type]) {
    const spec = TRIG_PARAM[key];
    chk(t, key, path, errors, spec[0], spec[1], spec[2]);
  }
  // `name` is required for event triggers — `chk` only checks present fields.
  if (t.type === "event" && !("name" in t)) {
    fail(errors, j(path, "name"), undefined, TRIG_PARAM.name[1], TRIG_PARAM.name[2]);
  }
}

// Primitive values that are one predicate + one message (spec §4.1).
// [predicate, expected, example for the fix]
const PRIM_VALUE: Record<string, [(v: unknown) => boolean, string, string]> = {
  opacity: [(v) => isNum(v) && v >= 0 && v <= 1, RANGE01, "0"],
  rotate: [
    (v) => isNum(v) || (isStr(v) && ANGLE_RE.test(v)),
    'a number of degrees, or an angle string like "45deg"',
    "45",
  ],
  "clip-path": [
    (v) => isStr(v) && v.trim().startsWith("inset("),
    `an inset string like ${INSET_EX}`,
    INSET_EX,
  ],
  "stroke-dashoffset": [
    (v) => v === "length" || isNum(v),
    'a number, or "length"',
    '"length"',
  ],
};

/** Validate an object-shaped primitive value against [key, kind] pairs. */
function checkObjKeys(
  v: Rec,
  path: string,
  errors: AniminError[],
  shape: [string, string][],
): void {
  checkUnknownFields(
    v,
    shape.map(([k]) => k),
    path,
    errors,
  );
  for (const [k, kind] of shape) {
    const c = VALUE_CHECK[kind];
    chk(v, k, path, errors, c[0], c[1], `Use ${k}: ${c[2]}.`);
  }
}

/** Validate one primitive value against its primitive's shape (spec §4.1). */
function checkPrimitiveValue(
  name: string,
  v: unknown,
  path: string,
  errors: AniminError[],
): void {
  const spec = PRIM_VALUE[name];
  if (spec) {
    chkv(v, path, errors, spec[0], spec[1], `Use ${leaf(path)}: ${spec[2]}.`);
    return;
  }
  if (name === "translate") {
    if (!isRecord(v)) {
      fail(errors, path, v, "an { x, y } object", `Use ${leaf(path)}: { x: 0, y: 24 }.`);
      return;
    }
    checkObjKeys(v, path, errors, [["x", "len"], ["y", "len"]]);
    return;
  }
  if (name === "scale") {
    if (isNum(v)) {
      checkParam("pos", v, path, errors);
      return;
    }
    if (!isRecord(v)) {
      fail(errors, path, v, "a number > 0 or { x, y }", `Use ${leaf(path)}: 0.9.`);
      return;
    }
    checkObjKeys(v, path, errors, [["x", "pos"], ["y", "pos"]]);
    return;
  }
  if (name === "tilt") {
    if (!isRecord(v)) {
      fail(errors, path, v, "a tilt object", `Use ${leaf(path)}: { y: -45 }.`);
      return;
    }
    checkObjKeys(v, path, errors, [["x", "ang"], ["y", "ang"], ["perspective", "per"], ["depth", "dep"]]);
    return;
  }
  // filter
  if (!isRecord(v)) {
    fail(errors, path, v, "a filter object", `Use ${leaf(path)}: { blur: 8 }.`);
    return;
  }
  checkObjKeys(v, path, errors, [["blur", "nnl"], ["brightness", "num0"]]);
}

/** Validate one primitive config (spec §3.2, rules F–H). */
function validatePrimitive(p: unknown, path: string, errors: AniminError[]): void {
  if (!isRecord(p)) {
    fail(errors, path, p, "a primitive object", `Use { name: "opacity", from: 0, to: 1 }.`);
    return;
  }
  checkUnknownFields(p, PRIMITIVE_FIELDS, path, errors);
  if (!isStr(p.name) || !PRIMITIVE_NAMES.includes(p.name)) {
    const suggestion = isStr(p.name) ? closestMatch(p.name, PRIMITIVE_NAMES) : null;
    fail(
      errors,
      j(path, "name"),
      p.name,
      `one of: ${quoted(PRIMITIVE_NAMES)}`,
      suggestion ? `Did you mean name: "${suggestion}"?` : `Use name: "opacity".`,
    );
    return;
  }
  const name = p.name;
  if ("from" in p) checkPrimitiveValue(name, p.from, j(path, "from"), errors);
  if ("to" in p) checkPrimitiveValue(name, p.to, j(path, "to"), errors);
  if (!("keyframes" in p)) return;
  const kf = p.keyframes;
  if (!Array.isArray(kf) || kf.length < 2) {
    fail(
      errors,
      j(path, "keyframes"),
      kf,
      "at least 2 keyframe values",
      Array.isArray(kf) ? "Add at least 2 keyframe values." : "Use keyframes: [0, 1].",
    );
    return;
  }
  let prevOffset = -1;
  kf.forEach((entry, i) => {
    const epath = `${path}.keyframes[${i}]`;
    // { value, offset } form — only when the entry carries one of those
    // keys; otherwise it is a bare primitive value (e.g. { x, y }).
    if (isRecord(entry) && ("value" in entry || "offset" in entry)) {
      checkUnknownFields(entry, ["value", "offset"], epath, errors);
      if ("value" in entry) checkPrimitiveValue(name, entry.value, `${epath}.value`, errors);
      else fail(errors, `${epath}.value`, undefined, "a keyframe value", "Add a value.");
      const off = entry.offset;
      if (!("offset" in entry) || !isNum(off) || off < 0 || off > 1) {
        fail(errors, `${epath}.offset`, off, RANGE01, "Use offset: 0.5.");
        return;
      }
      if (off < prevOffset) {
        fail(errors, `${epath}.offset`, off, "an offset ≥ the previous one", "Use non-decreasing offsets.");
        return;
      }
      prevOffset = off;
    } else {
      checkPrimitiveValue(name, entry, epath, errors);
    }
  });
}

interface ValidateOpts {
  nested: boolean;
  ancestors: Set<object>;
}

/** Shared by animations and sequences: a trigger lives only on the outermost config (§5.4). */
function checkTrigger(cfg: Rec, path: string, opts: ValidateOpts, errors: AniminError[]): void {
  if (!("trigger" in cfg)) return;
  if (opts.nested) {
    fail(
      errors,
      j(path, "trigger"),
      cfg.trigger,
      "no trigger",
      "Move the trigger to the top level.",
      "triggers are only allowed on the outermost config",
    );
  } else {
    validateTrigger(cfg.trigger, j(path, "trigger"), errors);
  }
}

/** Validate a single animation config (spec §3.1, rules A–E, M). */
function validateAnimation(
  cfg: Rec,
  path: string,
  opts: ValidateOpts,
  errors: AniminError[],
): void {
  const effectsWin = Array.isArray(cfg.effects) && cfg.effects.length > 0;
  const presetName = isStr(cfg.preset) ? cfg.preset : null;
  const meta = presetName !== null ? PRESET_META[presetName] : undefined;

  checkUnknownFields(
    cfg,
    meta !== undefined ? [...ANIMATION_FIELDS, ...Object.keys(meta[2])] : ANIMATION_FIELDS,
    path,
    errors,
  );

  // Rule A: exactly one of preset / effects; effects wins, preset ignored.
  const hasPreset = "preset" in cfg;
  const hasEffects = "effects" in cfg;
  if (effectsWin) {
    (cfg.effects as unknown[]).forEach((p, i) => {
      validatePrimitive(p, j(path, `effects[${i}]`), errors);
    });
  } else if (hasPreset && isStr(cfg.preset)) {
    if (meta === undefined) {
      const suggestion = closestMatch(cfg.preset, PRESET_NAMES);
      fail(
        errors,
        j(path, "preset"),
        cfg.preset,
        "a known preset name",
        suggestion
          ? `Did you mean "${suggestion}"?`
          : `Valid presets are: ${PRESET_NAMES.join(", ")}.`,
        undefined,
        "ANIMIN_UNKNOWN_PRESET",
      );
    } else {
      // Rule E: preset parameter overrides, validated by kind.
      for (const [param, kind] of Object.entries(meta[2])) {
        if (param === "direction") continue; // handled with the timing field below
        if (param in cfg) checkParam(kind, cfg[param], j(path, param), errors);
      }
    }
  } else if (hasPreset) {
    fail(errors, j(path, "preset"), cfg.preset, "a preset name string", `Use preset: "fade-up".`);
  } else if (!hasEffects || (Array.isArray(cfg.effects) && cfg.effects.length === 0)) {
    fail(
      errors,
      "preset|effects",
      { preset: cfg.preset ?? null, effects: cfg.effects ?? null },
      'one of "preset" or "effects"',
      'Add preset: "fade-up", or effects: [{ name: "opacity", from: 0, to: 1 }]',
      'one of "preset" or "effects" is required',
    );
  }
  if ("effects" in cfg && !Array.isArray(cfg.effects)) {
    fail(errors, j(path, "effects"), cfg.effects, "a primitive array", `Use effects: [{ name: "opacity", from: 0, to: 1 }].`);
  }

  chk(cfg, "duration", path, errors, isTime, TIME_RANGE, "Use duration: 600.");
  chk(cfg, "delay", path, errors, isTime, TIME_RANGE, "Use delay: 600.");
  checkEasing(cfg, path, errors);
  // Rule N: a CSS transform-origin value — a non-empty string only;
  // full grammar checking would cost bytes for a value CSS ignores
  // silently when invalid.
  chk(
    cfg, "origin", path, errors,
    (v) => isStr(v) && v.trim() !== "",
    "a CSS transform-origin value",
    'Use origin: "50% 50%".',
  );
  chk(cfg, "iterations", path, errors, (v) => v === "infinite" || (isNum(v) && v >= 1), 'a number ≥ 1 or "infinite"', "Use iterations: 1.");

  // `direction`: the timing field, unless the value is a preset edge
  // (wipe-in/out, slide-out, page-turn) — the two value sets are disjoint.
  if ("direction" in cfg) {
    const v = cfg.direction;
    const edgeKind = meta !== undefined ? meta[2].direction : undefined;
    const ok =
      (isStr(v) && TIMING_DIRECTIONS.includes(v)) ||
      (isStr(v) && edgeKind !== undefined && (edgeKind === "e4" ? EDGES4.includes(v) : EDGES2.includes(v)));
    if (!ok) {
      fail(
        errors,
        j(path, "direction"),
        v,
        edgeKind === "e2"
          ? `one of: ${quoted(TIMING_DIRECTIONS)}, "left", "right"`
          : edgeKind !== undefined
            ? `one of: ${quoted(TIMING_DIRECTIONS)}, or a preset direction`
            : `one of: ${quoted(TIMING_DIRECTIONS)}`,
        // Page-turn / slide-out edges are left/right only (#110):
        // up/down get the concrete fix, not the timing default.
        edgeKind === "e2"
          ? `Use direction: "left" or "right".`
          : `Use direction: "normal".`,
      );
    }
  }

  checkEnum(cfg, "fill", ["none", "forwards", "backwards", "both"], path, errors);
  checkEnum(cfg, "mode", ["in", "out"], path, errors);
  // Rule M (#120): direction-neutral presets (natural null) take no
  // mode — reject instead of silently ignoring. Effects win (Rule A):
  // there mode inverts the custom effects, so it stays valid.
  if (
    !effectsWin &&
    meta !== undefined &&
    meta[0] === null &&
    (cfg.mode === "in" || cfg.mode === "out")
  ) {
    fail(
      errors,
      j(path, "mode"),
      cfg.mode,
      `no mode ("${presetName}" is direction-neutral)`,
      "Remove mode.",
    );
  }
  checkEnum(cfg, "interrupt", ["cancel", "finish"], path, errors);
  checkEnum(cfg, "reducedMotion", ["auto", "opacity", "instant", "off"], path, errors);
  checkTarget(cfg, path, errors);
  checkTrigger(cfg, path, opts, errors);
}

/** Validate one step of a sequence (spec §3.3). */
function validateStep(
  step: unknown,
  path: string,
  opts: ValidateOpts,
  errors: AniminError[],
): void {
  if (!isRecord(step)) {
    fail(errors, path, step, "a step object", `Use { config: { preset: "fade-up" } }.`);
    return;
  }
  checkUnknownFields(step, STEP_FIELDS, path, errors);
  chk(step, "at", path, errors, isTime, TIME_RANGE, "Use at: 0.");
  checkTarget(step, path, errors);
  const config = step.config;
  if (!("config" in step) || !isRecord(config)) {
    fail(errors, j(path, "config"), "config" in step ? config : undefined, "a config object", `Use config: { preset: "fade-up" }.`);
    return;
  }
  if ("steps" in config) validateSequence(config, j(path, "config"), opts, errors);
  else validateAnimation(config, j(path, "config"), opts, errors);
}

/** Validate a sequence config (spec §3.3, rules I–L). */
function validateSequence(
  seq: Rec,
  path: string,
  opts: ValidateOpts,
  errors: AniminError[],
): void {
  if (opts.ancestors.has(seq)) {
    fail(
      errors,
      j(path, "steps"),
      null,
      "a non-cyclic sequence",
      "Break the cycle — a sequence cannot contain itself.",
      "cyclic sequence detected",
    );
    return;
  }
  const ancestors = new Set(opts.ancestors);
  ancestors.add(seq);
  const childOpts: ValidateOpts = { nested: true, ancestors };

  checkUnknownFields(seq, [...SEQUENCE_FIELDS, "duration", "easing"], path, errors);

  // Rule J: timing lives on steps, never on the sequence.
  if ("duration" in seq) {
    fail(
      errors,
      j(path, "duration"),
      seq.duration,
      "no duration",
      "Set duration on the step configs.",
      "sequences do not take a duration — it is computed from the steps",
    );
  }
  if ("easing" in seq) {
    fail(
      errors,
      j(path, "easing"),
      seq.easing,
      "no easing",
      "Set easing on the step configs.",
      "sequences do not take an easing",
    );
  }
  checkTrigger(seq, path, opts, errors);
  checkEnum(seq, "mode", ["serial", "parallel"], path, errors);

  if ("stagger" in seq) {
    const s = seq.stagger;
    if (!isRecord(s)) {
      fail(errors, j(path, "stagger"), s, "a stagger object", "Use stagger: { gap: 80 }.");
    } else {
      checkUnknownFields(s, STAGGER_FIELDS, j(path, "stagger"), errors);
      chk(s, "gap", j(path, "stagger"), errors, isTime, TIME_RANGE, "Use gap: 80.");
      checkEnum(s, "from", ["first", "last", "center", "edges"], j(path, "stagger"), errors);
    }
  }

  if (!Array.isArray(seq.steps) || seq.steps.length === 0) {
    fail(errors, j(path, "steps"), seq.steps, "a non-empty array of steps", "Add at least one step.");
    return;
  }
  seq.steps.forEach((step, i) => {
    validateStep(step, j(path, `steps[${i}]`), childOpts, errors);
  });
}

/**
 * Validate a config (spec §3.4). Pure, never throws: every failure is
 * collected into `errors` with its field, expected value, and fix.
 * Accepts an AnimationConfig or a SequenceConfig (detected by `steps`).
 */
export function validate(config: unknown): ValidationResult {
  const errors: AniminError[] = [];
  try {
    if (!isRecord(config)) {
      fail(
        errors,
        "config",
        config,
        "a config object",
        'Pass an object like { preset: "fade-up" }.',
      );
      return { valid: false, errors };
    }
    if ("steps" in config) {
      validateSequence(config, "", { nested: false, ancestors: new Set() }, errors);
    } else {
      validateAnimation(config, "", { nested: false, ancestors: new Set() }, errors);
    }
  } catch {
    // `validate` never throws (spec §3.4): an unexpected internal failure
    // becomes one last error instead of an exception.
    fail(errors, "config", null, "a valid config", "Fix the config.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Default duration in ms for one animation (Rule M + spec §8 defaults).
 * Exported for the compiler (spec §4.3): timing resolution must be the
 * same function the validator's total-duration math uses, not a copy.
 */
export function defaultDuration(cfg: Rec, fallback?: number): number {
  const presetName = isStr(cfg.preset) ? cfg.preset : null;
  const meta = presetName !== null ? PRESET_META[presetName] : undefined;
  // A preset registered at runtime has no table row: its definition's
  // declared duration is the default (step 9) — the generic 600/400
  // mode default only applies when nothing is declared. Built-ins
  // always have a row, so Rule M is untouched for them.
  if (meta === undefined) return fallback ?? (cfg.mode === "out" ? 400 : 600);
  if (meta[0] === null) return meta[1];
  const effective = cfg.mode === "out" || cfg.mode === "in" ? cfg.mode : meta[0];
  if (effective === meta[0]) return meta[1];
  return effective === "in" ? 600 : 400;
}

/** Duration of one animation in ms: duration × iterations + delay. */
function animationMs(cfg: Rec): number {
  const d = parseTime(cfg.duration);
  const duration = d !== null && d >= 0 && d <= TIME_MAX ? d : defaultDuration(cfg);
  const iterations =
    cfg.iterations === "infinite"
      ? Number.POSITIVE_INFINITY
      : isNum(cfg.iterations)
        ? cfg.iterations
        : 1;
  const delay = parseTime(cfg.delay) ?? 0;
  return duration * iterations + delay;
}

/** Total duration of a sequence in ms (spec §3.3 Rule L, §5.1). */
function sequenceMs(seq: Rec): number {
  const steps = Array.isArray(seq.steps) ? seq.steps : [];
  if (steps.length === 0) return 0;
  const stagger = isRecord(seq.stagger) ? seq.stagger : null;
  const gap = stagger !== null ? (parseTime(stagger.gap) ?? 80) : 0;
  const serial = seq.mode !== "parallel";
  let cursor = 0;
  let total = 0;
  steps.forEach((step, i) => {
    if (!isRecord(step) || !isRecord(step.config)) return;
    const stepDur =
      "steps" in step.config ? sequenceMs(step.config) : animationMs(step.config);
    const offset = stagger !== null ? i * gap : 0;
    const at = "at" in step ? (parseTime(step.at) ?? 0) : null;
    let start: number;
    if (serial) {
      start = (at !== null ? Math.max(cursor, at) : cursor) + offset;
      cursor = Math.max(cursor, start + stepDur);
    } else {
      start = (at ?? 0) + offset;
    }
    total = Math.max(total, start + stepDur);
  });
  return total;
}

/**
 * Total duration of a config in ms (spec §3.3 Rule L). Serial: Σ step
 * durations + Σ stagger offsets; parallel: max(step durations + offsets).
 * A step's duration is duration × iterations + delay; `at` is an absolute
 * start offset (serial steps never start before the previous step
 * finishes). "infinite" iterations give Infinity. Assumes a valid config.
 */
export function totalDuration(config: AnimationConfig | SequenceConfig): number {
  if (!isRecord(config)) return 0;
  if ("steps" in config) return sequenceMs(config);
  return animationMs(config);
}

export type { AnimationConfig, PrimitiveConfig, SequenceConfig };
