// Animin — effect-ID string (spec §10.4, #156).
//
// One short string identifies a fully configured effect:
// `zoom ent dur:2000 scl:0.5 org:br eas:s`. Every option has a
// three-letter code; omitted options take the preset's smart
// defaults (PRESET_DEFAULTS). The same string works in
// `data-animin`, in `animin(el, string)`, and round-trips through
// `parseEffect` / `stringifyEffect` to one canonical ID: fixed code
// order, lowercase, ms / bare px, default-equal options omitted.
// Trigger codes parse but are excluded from the canonical ID —
// when it runs is not what it is. Custom primitive effects stay
// JSON; raw cubic-bezier stays out (grammar collision).

import { AniminError, editDistance } from "./errors";
import { BUILTIN_EASING_NAMES, isRegisteredEasing } from "./easings";
import { NINE, nineCode } from "./nine";
import { PRESET_DEFAULTS, PRESET_META, PRESET_NAMES, REMOVED_PRESETS } from "./preset-meta";
import { defaultDuration, parseTime } from "./timing";
import type { AnimationConfig, SequenceConfig, Step, TriggerConfig } from "./types";
import { validate } from "./validate";

const EASING_CODES: Record<string, string> = {
  l: "linear", e: "ease", ei: "ease-in", eo: "ease-out",
  eio: "ease-in-out", s: "smooth", o: "overshoot",
};
const EASING_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(EASING_CODES).map(([c, n]) => [n, c]),
);
const DIR_WORDS: Record<string, string> = {
  u: "top", up: "top", d: "bottom", down: "bottom",
  l: "left", left: "left", r: "right", right: "right",
};
/** Param code → config field (preset params, applicability via meta). */
const PARAM_CODES: Record<string, string> = {
  dir: "direction", dst: "distance", scl: "scale", blr: "blur",
  gap: "gap", sft: "softness", ang: "angle", per: "perspective", dep: "depth",
};
const CODES = [
  "dur", "del", "eas", "org", ...Object.keys(PARAM_CODES),
  "rpt", "swg", "fil", "int", "rdm", "trg", "thr",
];
const FLAGS = ["ent", "ext", "swg", "once", "rev"];
const TRIGGERS: Record<string, string> = {
  load: "load", view: "in-view", "in-view": "in-view", hover: "hover",
  focus: "focus", click: "click", event: "event", manual: "manual",
};

function suggestion(word: string, candidates: readonly string[]): string | null {
  const scored = candidates
    .map((c) => {
      // Adjacent transposition (dru → dur) counts as one edit.
      let d = editDistance(word, c);
      for (let i = 0; i + 1 < word.length; i++) {
        if (word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2) === c) d = 1;
      }
      return { c, d: c.startsWith(word) || word.startsWith(c) ? 0 : d };
    })
    .filter((x) => x.d <= 2)
    .sort((a, b) => a.d - b.d);
  return scored.length > 0 && (scored.length === 1 || scored[0].d < scored[1].d)
    ? scored[0].c
    : null;
}

export interface EffectParse {
  config?: AnimationConfig | SequenceConfig;
  error?: string;
}

/**
 * Parse an effect string into the same config the JS API takes.
 * Pure, whole-or-nothing: any error fails the whole string.
 */
export function parseEffectString(value: string): EffectParse {
  let pos = 0;
  const fail = (msg: string): never => { throw new Error(msg); };
  const skipWs = (): void => { while (pos < value.length && /\s/.test(value[pos])) pos++; };
  const peek = (): string => { skipWs(); return value[pos] ?? ""; };
  const token = (): string => {
    skipWs();
    const start = pos;
    while (pos < value.length && !/[\s+|()]/.test(value[pos])) pos++;
    return value.slice(start, pos);
  };
  const num = (tok: string, raw: string, re: RegExp, what: string): number => {
    const m = re.exec(raw);
    if (!m) fail(`bad ${what} "${tok}"`);
    return Number((m as RegExpExecArray)[1]);
  };

  function parseAnimation(): AnimationConfig {
    const name = token();
    if (name === "") fail(`empty group near "${peek() || "end of string"}" — add a preset name`);
    if (!PRESET_NAMES.includes(name)) {
      const removed = REMOVED_PRESETS[name];
      const hint = suggestion(name, PRESET_NAMES);
      fail(removed
        ? `unknown preset "${name}" — removed in the 17-preset consolidation (#150); use ${removed}`
        : `unknown preset "${name}"${hint ? ` — did you mean "${hint}"?` : ""}`);
    }
    const cfg: AnimationConfig = { preset: name };
    const trigger: Record<string, unknown> = {};
    const seen = new Set<string>();
    const dup = (key: string, tok: string): void => {
      if (seen.has(key)) fail(`duplicate ${tok.includes(":") ? "option" : "flag"} "${tok.includes(":") ? tok : tok.split(":")[0]}" on "${name}"`);
      seen.add(key);
    };
    for (;;) {
      const c = peek();
      if (c === "" || c === "+" || c === "|" || c === ")") break;
      const tok = token();
      if (tok === "") fail(`unexpected "${c}" after "${name}"`);
      const colon = tok.indexOf(":");
      if (colon === -1) {
        if (!FLAGS.includes(tok)) {
          // `out` was the exit flag pre-#162 — name its replacement.
          const hint = tok === "out" ? "ext" : suggestion(tok, FLAGS);
          fail(`unknown flag "${tok}"${hint ? ` — did you mean "${hint}"?` : ` — use ${FLAGS.join("/")}`}`);
        }
        if (tok === "ent" || tok === "ext") {
          dup("mode", tok);
          cfg.mode = tok === "ent" ? "enter" : "exit";
        } else if (tok === "swg") { dup("swg", tok); cfg.swing = true; }
        else if (tok === "once") { dup("once", tok); trigger.once = true; }
        else { dup("rev", tok); trigger.reverse = true; }
        continue;
      }
      const key = tok.slice(0, colon);
      const raw = tok.slice(colon + 1);
      if (!CODES.includes(key)) {
        const hint = suggestion(key, CODES);
        fail(`unknown option "${tok}"${hint ? ` — did you mean "${hint}:"?` : ""}`);
      }
      dup(key, tok);
      if (key === "dur" || key === "del" || key === "gap") {
        const ms = num(tok, raw, /^(\d+(?:\.\d+)?)(ms|s)?$/, "time");
        const scaled = raw.endsWith("s") && !raw.endsWith("ms") ? ms * 1000 : ms;
        if (scaled > 60000) fail(`time "${tok}" is over the 60000ms maximum`);
        if (key === "gap") {
          if (PRESET_META[name][2].gap === undefined) fail(`"${tok}" does not apply to preset "${name}"`);
          cfg.gap = scaled;
        } else if (key === "dur") cfg.duration = scaled;
        else cfg.delay = scaled;
      } else if (key === "eas") {
        const easing = EASING_CODES[raw] ??
          ((BUILTIN_EASING_NAMES as readonly string[]).includes(raw) || isRegisteredEasing(raw) ? raw : undefined);
        if (easing === undefined) {
          const hint = suggestion(raw, [...Object.keys(EASING_CODES), ...BUILTIN_EASING_NAMES]);
          fail(`unknown easing "${tok}"${hint ? ` — did you mean "eas:${hint}"?` : ""}`);
        }
        cfg.easing = easing;
      } else if (key === "org") {
        const code = raw.toLowerCase();
        if (!(code in NINE)) fail(`unknown origin "${tok}" — use org:tl/tc/tr/ml/mc/mr/bl/bc/br`);
        cfg.origin = code;
      } else if (key === "rpt") {
        if (raw === "inf" || raw === "forever") cfg.repeat = "forever";
        else cfg.repeat = num(tok, raw, /^(\d+(?:\.\d+)?)$/, "repeat");
      } else if (key === "swg") {
        if (raw !== "0" && raw !== "1") fail(`bad swing "${tok}" — use swg or swg:0`);
        cfg.swing = raw === "1";
      } else if (key === "fil") {
        const v = { none: "none", fwd: "forwards", forwards: "forwards", bck: "backwards", backwards: "backwards", both: "both" }[raw];
        if (v === undefined) fail(`unknown fill "${tok}" — use fil:none/fwd/bck/both`);
        cfg.fill = v as AnimationConfig["fill"];
      } else if (key === "int") {
        if (raw !== "cancel" && raw !== "finish") fail(`unknown interrupt "${tok}" — use int:cancel/finish`);
        cfg.interrupt = raw as "cancel" | "finish";
      } else if (key === "rdm") {
        if (!["auto", "opacity", "instant", "off"].includes(raw)) fail(`unknown reduced-motion "${tok}" — use rdm:auto/opacity/instant/off`);
        cfg.reducedMotion = raw as AnimationConfig["reducedMotion"];
      } else if (key === "trg") {
        const v = TRIGGERS[raw];
        if (v === undefined) fail(`unknown trigger "${tok}" — use trg:load/view/hover/focus/click/event/manual`);
        trigger.type = v;
      } else if (key === "thr") {
        trigger.threshold = num(tok, raw, /^(\d+(?:\.\d+)?)$/, "threshold");
      } else {
        // Preset params: applicability is strict per preset.
        const param = PARAM_CODES[key];
        if (PRESET_META[name][2][param] === undefined) {
          fail(`"${tok}" does not apply to preset "${name}"`);
        }
        if (key === "dir") {
          const edge = DIR_WORDS[raw.toLowerCase()] ?? nineCode(raw);
          if (edge === undefined || edge === "mc") {
            fail(`unknown direction "${tok}" — use dir:tl/tc/tr/ml/mr/bl/bc/br (mc = no travel) or dir:u/d/l/r`);
          }
          const kind = PRESET_META[name][2].direction;
          if (kind === "e2" && !["left", "right", "ml", "mr"].includes(edge)) {
            fail(`"${tok}" does not apply to preset "${name}"`);
          }
          cfg.direction = (kind === "e2"
            ? edge === "ml" ? "left" : edge === "mr" ? "right" : edge
            : edge) as AnimationConfig["direction"];
        } else if (key === "scl" || key === "sft") {
          cfg[param] = num(tok, raw, /^(-?\d+(?:\.\d+)?)$/, param);
        } else {
          const suffix = key === "ang" ? "deg" : "px";
          cfg[param] = num(tok, raw, new RegExp(`^(-?\\d+(?:\\.\\d+)?)(${suffix})?$`), param);
        }
      }
    }
    if (Object.keys(trigger).length > 0) {
      if (trigger.type === undefined) trigger.type = "in-view";
      cfg.trigger = trigger as unknown as TriggerConfig;
    }
    return cfg;
  }

  function parseTerm(): AnimationConfig | SequenceConfig {
    if (peek() === "(") {
      pos++;
      const inner = parseSequence();
      if (peek() !== ")") fail(`unbalanced "(" — add the closing ")"`);
      pos++;
      return inner.steps.length === 1 ? inner.steps[0].config : inner;
    }
    return parseAnimation();
  }
  function parseGroup(): Step {
    const terms: Array<AnimationConfig | SequenceConfig> = [parseTerm()];
    while (peek() === "+") { pos++; terms.push(parseTerm()); }
    return terms.length === 1
      ? { config: terms[0] }
      : { config: { steps: terms.map((config) => ({ config })), mode: "parallel" } };
  }
  function parseSequence(): SequenceConfig {
    const steps: Step[] = [parseGroup()];
    while (peek() === "|") { pos++; steps.push(parseGroup()); }
    return { steps, mode: "serial" };
  }

  try {
    if (peek() === "") fail(`empty effect string — add a preset name`);
    const seq = parseSequence();
    const rest = peek();
    if (rest !== "") fail(`unexpected "${rest}" — check the parentheses`);
    const config: AnimationConfig | SequenceConfig =
      seq.steps.length === 1 ? seq.steps[0].config : seq;
    const check = validate(config);
    if (!check.valid) return { error: check.errors[0].message };
    return { config };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Parse an effect string; throws `AniminError` on any error. */
export function parseEffect(value: string): AnimationConfig | SequenceConfig {
  const parsed = parseEffectString(value);
  if (parsed.config === undefined) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "effect",
      received: value,
      expected: "a valid effect string",
      fix: parsed.error ?? "Fix the effect string.",
    });
  }
  return parsed.config;
}

const fmt = (n: number): string => String(Math.round(n * 1e6) / 1e6);
const EDGE_CODE: Record<string, string> = { top: "tc", bottom: "bc", left: "ml", right: "mr" };

function unsupported(what: string): never {
  throw new AniminError({
    code: "ANIMIN_UNSUPPORTED",
    field: "effect",
    received: what,
    expected: "a preset config (custom effects stay JSON)",
    fix: "Use the JSON config spelling for custom effects.",
  });
}

function stringifyAnimation(cfg: AnimationConfig): string {
  if (cfg.effects !== undefined || typeof cfg.preset !== "string") unsupported("custom effects");
  const name = cfg.preset;
  const meta = PRESET_META[name];
  if (meta === undefined) unsupported(`preset "${name}"`);
  const def = PRESET_DEFAULTS[name] ?? { easing: "smooth" };
  const check = validate(cfg);
  if (!check.valid) throw check.errors[0];
  const parts: string[] = [name];
  // Mode: emit only when it differs from the natural direction —
  // ent on a natural-enter preset is the default, so it omits.
  if (cfg.mode !== undefined && cfg.mode !== meta[0]) parts.push(cfg.mode === "enter" ? "ent" : "ext");
  const dur = parseTime(cfg.duration);
  if (dur !== null && dur !== defaultDuration(cfg as Record<string, unknown>)) parts.push(`dur:${fmt(dur)}`);
  const del = parseTime(cfg.delay);
  if (del !== null && del !== 0) parts.push(`del:${fmt(del)}`);
  if (cfg.easing !== undefined && cfg.easing !== def.easing) {
    parts.push(`eas:${EASING_BY_NAME[cfg.easing] ?? cfg.easing}`);
  }
  // Origin: mc is the shared default; page-turn's hinge follows dir.
  const org = typeof cfg.origin === "string" ? nineCode(cfg.origin) : undefined;
  if (cfg.origin !== undefined && org === undefined) unsupported(`origin "${cfg.origin}"`);
  const hinge = name === "page-turn"
    ? (cfg.direction === "right" || def.direction === "right" && cfg.direction === undefined ? "mr" : "ml")
    : "mc";
  if (org !== undefined && org !== hinge) parts.push(`org:${org}`);
  // Preset params in fixed table order.
  const order: Array<[string, string]> = [
    ["dir", "direction"], ["dst", "distance"], ["scl", "scale"], ["blr", "blur"],
    ["gap", "gap"], ["sft", "softness"], ["ang", "angle"], ["per", "perspective"], ["dep", "depth"],
  ];
  for (const [code, param] of order) {
    const v = cfg[param];
    if (v === undefined) continue;
    if (param === "direction") {
      const kind = meta[2].direction;
      const canon = kind === "e2"
        ? (v === "left" ? "l" : "r")
        : (EDGE_CODE[v as string] ?? (v as string).toLowerCase());
      const defCanon = kind === "e2"
        ? (def.direction === "left" ? "l" : def.direction === "right" ? "r" : undefined)
        : def.direction !== undefined
          ? (EDGE_CODE[def.direction as string] ?? (def.direction as string))
          : undefined;
      if (canon !== defCanon) parts.push(`dir:${canon}`);
    } else if (param === "gap") {
      const ms = parseTime(v as number | string);
      if (ms !== null && ms !== def.gap) parts.push(`gap:${fmt(ms)}`);
    } else if (typeof v === "number") {
      if (v !== def[param]) parts.push(`${code}:${fmt(v)}`);
    } else {
      const n = parseFloat(String(v));
      if (!/^-?\d+(?:\.\d+)?px$/.test(String(v)) || Number.isNaN(n)) unsupported(`${param} "${String(v)}"`);
      if (n !== def[param]) parts.push(`${code}:${fmt(n)}`);
    }
  }
  const repeat = cfg.repeat ?? def.repeat ?? 1;
  const defRepeat = def.repeat ?? 1;
  if (repeat !== defRepeat) parts.push(`rpt:${repeat === "forever" ? "inf" : fmt(repeat)}`);
  const swing = cfg.swing ?? def.swing ?? false;
  if (swing && def.swing !== true) parts.push("swg");
  else if (!swing && def.swing === true) parts.push("swg:0");
  if (cfg.fill !== undefined && cfg.fill !== "both") {
    parts.push(`fil:${{ none: "none", forwards: "fwd", backwards: "bck", both: "both" }[cfg.fill]}`);
  }
  if (cfg.interrupt !== undefined && cfg.interrupt !== "cancel") parts.push(`int:${cfg.interrupt}`);
  if (cfg.reducedMotion !== undefined && cfg.reducedMotion !== "auto") parts.push(`rdm:${cfg.reducedMotion}`);
  return parts.join(" ");
}

/**
 * Canonical effect ID for a preset config or sequence of them.
 * Triggers and targets are excluded (when/where, not what).
 */
export function stringifyEffect(config: AnimationConfig | SequenceConfig): string {
  if ("steps" in config) {
    const seq = config as SequenceConfig;
    if (seq.stagger !== undefined) unsupported("sequence stagger");
    const joiner = seq.mode === "parallel" ? " + " : " | ";
    return seq.steps.map((step) => {
      if (step.at !== undefined || step.target !== undefined) unsupported("step at/target");
      const inner = stringifyEffect(step.config);
      return "steps" in step.config ? `(${inner})` : inner;
    }).join(joiner);
  }
  return stringifyAnimation(config);
}
