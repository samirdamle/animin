// Animin — preset registry (spec §8, §9.3).
//
// The registry is the map, not the catalogue: it holds name → definition
// and knows nothing about the 17 built-ins except the direction mapping
// below. The built-in definitions live in `src/presets/` as data and
// register themselves on import, so the core bundle (`src/index.ts` →
// `dist/animin.min.js`) carries the registry but not the catalogue data
// — spec §13 excludes the data from the core budget, and §15 requires
// each preset to be its own importable module. Consequence, stated
// plainly: `import { animin } from "@samirdamle/animin"` alone does NOT
// resolve preset names — the presets entry (or an individual preset
// module) must be imported first. Step 12's README must lead with that
// import; the demo gallery (D3/D4) imports the entry.
//
// Direction mapping (spec §8): `direction` on fade / wipe /
// page-turn / shake / spin / bounce is a preset *parameter*
// (an edge), not the timing field —
// the validator already keeps the two value sets apart (§3.1). A bare
// scalar substitution cannot select an inset edge, so the registry
// resolves the direction before the compiler sees the definition: the
// definition's own from/to carry the default edge, and the resolver
// overwrites them with the effective edge. Custom presets registered
// with `registerPreset` do not get this treatment — their effects are
// used exactly as given (bare-string params still substitute).
import { AniminError, closestMatch } from "./errors";
import { PRESET_NAMES, REMOVED_PRESETS } from "./preset-meta";
import { NINE, nineCode, travelVector } from "./nine";
import type { AnimationConfig, PresetDefinition } from "./types";

const NAME_RE = /^[a-z][a-z0-9-]*$/;

/** Name → definition. Starts empty; `src/presets/` fills it on import. */
const registry = new Map<string, PresetDefinition>();

/**
 * Register a preset definition (spec §9.3). The name must be
 * kebab-case and not already taken — overwriting a built-in silently
 * would make demos unreproducible, so a duplicate throws. Mirrors
 * `registerEasing` (§7): same name rule, same error shape.
 */
export function registerPreset(
  name: string,
  definition: PresetDefinition,
): void {
  if (!NAME_RE.test(name)) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "name",
      received: name,
      expected: 'a kebab-case name, e.g. "my-preset"',
      fix: 'Use a lowercase name starting with a letter, e.g. registerPreset("my-preset", def).',
    });
  }
  if (registry.has(name)) {
    throw new AniminError({
      code: "ANIMIN_INVALID_CONFIG",
      field: "name",
      received: name,
      expected: "a preset name that is not already registered",
      fix: `Pick a different name — "${name}" is already taken.`,
    });
  }
  registry.set(name, definition);
}

/**
 * Look a preset up by name (spec §9.3). Throws `ANIMIN_UNKNOWN_PRESET`
 * with the closest match, exactly as the compiler does for an
 * unresolvable preset — one message for both paths.
 */
export function preset(name: string): PresetDefinition {
  const def = registry.get(name);
  if (def !== undefined) return def;
  const removed = REMOVED_PRESETS[name];
  const suggestion = closestMatch(name, PRESET_NAMES);
  throw new AniminError({
    code: "ANIMIN_UNKNOWN_PRESET",
    field: "preset",
    received: name,
    expected: "a known preset name",
    fix: removed
      ? `"${name}" was removed in the 17-preset consolidation (#150) — use ${removed}.`
      : suggestion
        ? `Did you mean "${suggestion}"?`
        : "Use a preset from the §8 catalogue.",
  });
}

/** True when `name` is a registered preset (built-in or custom). */
export function isRegisteredPreset(name: string): boolean {
  return registry.has(name);
}

// --- Direction presets (§8.2, §8.1 wipe rows) ---------------------------

const EDGES2 = ["left", "right"];

/** Wipe insets per edge: the hidden stop; the revealed stop is `inset(0)`. */
const WIPE_INSETS: Record<string, string> = {
  bottom: "inset(0 0 100% 0)",
  top: "inset(100% 0 0 0)",
  left: "inset(0 100% 0 0)",
  right: "inset(0 0 0 100%)",
};

/**
 * The effective `distance` param (#121): the config override when
 * given, else the definition default. A length — number (px) or CSS
 * length string (Rule H) — so resolvers must handle both spellings.
 */
function distanceParam(
  config: AnimationConfig | undefined,
  def: PresetDefinition,
  fallback: number,
): number | string {
  const v = config?.distance ?? def.defaults.distance;
  return typeof v === "number" || typeof v === "string" ? v : fallback;
}

/** Negate a length param: numbers arithmetically, strings as calc(). */
function negLength(v: number | string): number | string {
  return typeof v === "number" ? -v : `calc(-1 * ${v})`;
}

/** Scale a length param by a factor (shake's 0.75 inner stops, #121). */
function scaleLength(v: number | string, factor: number): number | string {
  if (factor === 0) return 0;
  if (typeof v === "number") return v * factor;
  return factor === 1 ? v : `calc(${factor} * ${v})`;
}

/**
 * The effective edge for a direction preset: the config's `direction`
 * when it names an edge, else the definition's default. A timing
 * direction (`normal` / `reverse` / `alternate` / `alternate-reverse`)
 * is not an edge — it belongs to the timing field, so the default edge
 * applies (the validator already enforces that the value is one or
 * the other, §3.1).
 */
function effectiveEdge(
  config: AnimationConfig | undefined,
  edges: string[],
  fallback: unknown,
): string {
  const v = config?.direction;
  if (typeof v === "string" && edges.includes(v)) return v;
  return typeof fallback === "string" && edges.includes(fallback)
    ? fallback
    : edges[0];
}

function withClip(
  def: PresetDefinition,
  from: string,
  to: string,
): PresetDefinition {
  return {
    ...def,
    effects: def.effects.map((p) =>
      p.name === "clip-path" ? { ...p, from, to } : p,
    ),
  };
}

/** A finite-number param override, else the definition default. */
function numParam(
  config: AnimationConfig | undefined,
  def: PresetDefinition,
  key: string,
  fallback: number,
): number {
  const v = config?.[key] ?? def.defaults[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * Directional fade (#150): `direction` names travel (top = up).
 * Enter starts opposite travel and arrives at rest; Exit leaves
 * toward travel. The compiler inverts stops for `mode: "exit"`
 * (Rule M), so the Exit pre-inversion form starts at the travel
 * offset — inversion then yields rest → travel offset. No edge
 * direction = plain opacity, definition untouched.
 */
function withFade(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const vec = travelVector(config?.direction);
  if (vec === undefined) return def;
  const d = distanceParam(config, def, 24);
  const travel = { x: scaleLength(d, vec[0]), y: scaleLength(d, vec[1]) };
  const opposite = { x: scaleLength(d, -vec[0]), y: scaleLength(d, -vec[1]) };
  const from = config?.mode === "exit" ? travel : opposite;
  return {
    ...def,
    defaults: { ...def.defaults, distance: d },
    effects: [
      ...def.effects,
      { name: "translate" as const, from, to: { x: 0, y: 0 } },
    ],
  };
}

/**
 * Page-turn (#110): rewrite the tilt stops for the effective hinge
 * edge, angle, perspective, and depth, and inject the hinge origin
 * into the defaults (the compiler reads it as the preset origin; an
 * explicit config `origin` — Rule N — still wins). Natural `in`
 * form: rotateY starts at the signed angle (left hinge negative,
 * right hinge positive) and settles to 0, with the offset-1/3 stop
 * at two-thirds of the angle so the turn progresses across the
 * whole run while opacity completes its first-third beat. Rule M
 * inversion mirrors the stops for `out`. The definition's own
 * effects carry the default left/90/1000/0 form for the catalogue
 * data; this resolver is what makes the params real.
 */
function withPageTurn(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const edge = effectiveEdge(config, EDGES2, def.defaults.direction ?? "left");
  const angle = numParam(config, def, "angle", 90);
  const perspective = numParam(config, def, "perspective", 1000);
  const depth = numParam(config, def, "depth", 0);
  const signed = edge === "left" ? -angle : angle;
  const stop = (fraction: number, offset: number) => ({
    value: {
      y: signed * fraction,
      perspective,
      depth: depth * fraction,
    },
    offset,
  });
  return {
    ...def,
    defaults: { ...def.defaults, origin: `${edge} center` },
    effects: def.effects.map((p) =>
      p.name === "tilt"
        ? { ...p, keyframes: [stop(1, 0), stop(2 / 3, 1 / 3), stop(0, 1)] }
        : p,
    ),
  };
}

/**
 * Shake (#115, #121): `top` / `bottom` shake vertically, `left` /
 * `right` horizontally; `distance` is the peak amplitude (default
 * 8) and the inner stops scale at 0.75×, same sign order. With no
 * distance override and a horizontal edge the definition passes
 * through untouched, so the compiled output is byte-identical to
 * before #115/#121.
 */
function withShake(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const vec = travelVector(config?.direction) ??
    travelVector(def.defaults.direction ?? "left")!;
  const diagonal = vec[0] !== 0 && vec[1] !== 0;
  const vertical = vec[0] === 0;
  if (!diagonal && !vertical && config?.distance === undefined) return def;
  const distance = distanceParam(config, def, 8);
  return {
    ...def,
    effects: def.effects.map((p) =>
      p.name === "translate"
        ? {
            ...p,
            keyframes: [0, -1, 1, -0.75, 0.75, 0].map((factor) =>
              diagonal
                ? { x: scaleLength(distance, vec[0] * factor), y: scaleLength(distance, vec[1] * factor) }
                : { [vertical ? "y" : "x"]: scaleLength(distance, factor) },
            ),
          }
        : p,
    ),
  };
}

/**
 * Spin (#116): `direction: "left"` spins anticlockwise — flip the
 * rotate end value to -360. `right` (clockwise) / unspecified / a
 * timing direction keep the definition untouched, so the compiled
 * output for those is byte-identical to before #116. `top` /
 * `bottom` never reach here: validation rejects them for spin
 * (`direction: "e2"` in preset-meta).
 */
function withSpin(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const edge = effectiveEdge(config, EDGES2, def.defaults.direction ?? "right");
  if (edge !== "left") return def;
  return {
    ...def,
    effects: def.effects.map((p) =>
      p.name === "rotate" ? { ...p, to: -360 } : p,
    ),
  };
}

/**
 * Bounce (#116, #121): bounce toward the selected edge by `distance`
 * (default 12) — `top` (default) is the definition's up form (the
 * compiler substitutes `-distance`); `bottom` flips the y sign,
 * `left` / `right` move the keyframes onto the x axis. Unspecified
 * keeps the definition untouched, byte-identical to before #116.
 */
function withBounce(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const vec = travelVector(config?.direction) ??
    travelVector(def.defaults.direction ?? "top")!;
  if (vec[0] === 0 && vec[1] === -1) return def; // definition form; compiler substitutes -distance
  const distance = distanceParam(config, def, 12);
  const peak = { x: scaleLength(distance, vec[0]), y: scaleLength(distance, vec[1]) };
  const rest = { x: 0, y: 0 };
  return {
    ...def,
    effects: def.effects.map((p) =>
      p.name === "translate" ? { ...p, keyframes: [rest, peak, rest] } : p,
    ),
  };
}

/** Float (#155): drift toward direction (default top) by distance. */
function withFloat(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const vec = travelVector(config?.direction);
  if (vec === undefined) return def;
  const distance = distanceParam(config, def, 10);
  return {
    ...def,
    effects: def.effects.map((p) =>
      p.name === "translate"
        ? { ...p, from: { x: 0, y: 0 }, to: { x: scaleLength(distance, vec[0]), y: scaleLength(distance, vec[1]) } }
        : p,
    ),
  };
}

/**
 * Wipe (#155): cardinal = inset; diagonal = triangle clip polygon
 * whose hypotenuse is the diagonal front. Travel br reveals from
 * the tl corner: polygon(0% 0%,0% 0%,0% 0%) → (0% 0%,200% 0%,0% 200%).
 */
function withWipe(
  def: PresetDefinition,
  config: AnimationConfig | undefined,
): PresetDefinition {
  const code = nineCode(config?.direction) ??
    nineCode(def.defaults.direction ?? "bottom")!;
  const [x, y] = NINE[code];
  if (x === 0 || y === 0) {
    const edge = x === 0 ? (y < 0 ? "top" : "bottom") : x < 0 ? "left" : "right";
    return withClip(def, WIPE_INSETS[edge], "inset(0)");
  }
  const ox = x < 0 ? 100 : 0;
  const oy = y < 0 ? 100 : 0;
  const from = `polygon(${ox}% ${oy}%, ${ox}% ${oy}%, ${ox}% ${oy}%)`;
  const to = `polygon(${ox}% ${oy}%, ${ox + (ox === 0 ? 200 : -200)}% ${oy}%, ${ox}% ${oy + (oy === 0 ? 200 : -200)}%)`;
  return withClip(def, from, to);
}

/**
 * The compiler's preset resolver (spec §4.3, §9.3): return the
 * definition for `name`, or `undefined` when unknown (the compiler
 * then throws `ANIMIN_UNKNOWN_PRESET`). The optional `config` is what
 * lets direction presets resolve their edge before the compiler sees
 * the definition — resolvers that ignore it still work; the contract
 * is `(name) => definition | undefined` with an optional second
 * argument, so the step-3 stub resolvers keep working unchanged.
 */
export function resolvePreset(
  name: string,
  config?: AnimationConfig,
): PresetDefinition | undefined {
  const def = registry.get(name);
  if (def === undefined) return undefined;
  if (name === "fade") return withFade(def, config);
  if (name === "wipe") return withWipe(def, config);
  if (name === "float") return withFloat(def, config);
  if (name === "page-turn") return withPageTurn(def, config);
  if (name === "shake") return withShake(def, config);
  if (name === "spin") return withSpin(def, config);
  if (name === "bounce") return withBounce(def, config);
  return def;
}
