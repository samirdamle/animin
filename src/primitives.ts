// Animin — the eight primitives (spec §4.1; tilt = 3D perspective, #108).
//
// One table, both paths. Each primitive's CSS property name, WAAPI
// property name, `--an-*` variable(s), identity default (Rule F),
// value rendering, and from-value var references live here. The
// compiler (step 3) and the scanner (step 10) both read this table,
// so the two paths can never disagree about a name again — step 3's
// `clipPath` vs `clip-path` var-ref bug came from the mapping living
// in two places (a switch in `primProps`, another in `cssProp`).
import type {
  FilterValue,
  Length,
  PrimitiveName,
  PrimitiveValue,
  ScaleValue,
  TiltValue,
  TranslateValue,
} from "./types";

/** Short canonical number: integers bare, floats trimmed to 6 decimals. */
export const fmt = (n: number): string => {
  const r = Math.round(n * 1e6) / 1e6;
  return String(r === 0 ? 0 : r);
};

/** A CSS length: a number is pixels, a string passes through. */
export const len = (v: Length | undefined, fallback: number): string =>
  v === undefined ? `${fallback}px` : typeof v === "number" ? `${fmt(v)}px` : v;

export interface PrimitiveDef {
  /** CSS property name in generated `@keyframes` text. */
  css: string;
  /** WAAPI property name in the shared keyframe representation. */
  waapi: string;
  /** `--an-*` variable(s) holding the primitive's from-value. */
  vars: readonly string[];
  /** Identity value (spec §4.1 Rule F). */
  identity: PrimitiveValue;
  /** Position in the locked transform order (tilt 0, translate 1, rotate 2, scale 3). Absent when the primitive owns its own property. */
  transformOrder?: number;
  /** Render a value to the property's CSS text. */
  render: (value: PrimitiveValue) => string | number;
  /** The from-value's variable values, parallel to `vars`. */
  varValues: (value: PrimitiveValue) => Array<string | number>;
  /** Rewrite a literal fragment so the from-value reads from its variable(s), with the literal as fallback. */
  varRef: (literal: string) => string;
  /** Tilt only: rewrite the to-stop fragment to read the `--an-to-*` variables. */
  varRefTo?: (literal: string) => string;
  /** Tilt only: variable values from both stops, parallel to `vars`. */
  allVarValues?: (from: PrimitiveValue, to: PrimitiveValue) => Array<string | number>;
}

/** Wrap a whole literal in one variable reference: `var(--an-x, <lit>)`. */
const wholeVar = (name: string) => (literal: string): string =>
  `var(${name}, ${literal})`;

export const PRIMITIVES: Record<PrimitiveName, PrimitiveDef> = {
  opacity: {
    css: "opacity",
    waapi: "opacity",
    vars: [],
    identity: 1,
    render: (v) => v as number,
    varValues: () => [],
    varRef: (s) => s,
  },
  translate: {
    css: "transform",
    waapi: "transform",
    vars: ["--an-x", "--an-y"],
    identity: { x: 0, y: 0 },
    transformOrder: 1,
    render: (v) => {
      const t = v as TranslateValue;
      return `translate(${len(t.x, 0)}, ${len(t.y, 0)})`;
    },
    varValues: (v) => {
      const t = v as TranslateValue;
      return [len(t.x, 0), len(t.y, 0)];
    },
    varRef: (s) =>
      s
        .replace(
          /translate3d\(([^,]+), ([^,]+), (.+)\) rotateX/,
          (_, x: string, y: string, z: string) =>
            `translate3d(var(--an-x, ${x}), var(--an-y, ${y}), ${z}) rotateX`,
        )
        .replace(
          /translate\(([^,]+), ([^)]+)\)/,
          (_, x: string, y: string) =>
            `translate(var(--an-x, ${x}), var(--an-y, ${y}))`,
        ),
  },
  scale: {
    css: "transform",
    waapi: "transform",
    vars: ["--an-scale"],
    identity: 1,
    transformOrder: 3,
    render: (v) =>
      typeof v === "number"
        ? `scale(${fmt(v)})`
        : `scale(${fmt((v as ScaleValue).x ?? 1)}, ${fmt((v as ScaleValue).y ?? 1)})`,
    varValues: (v) =>
      typeof v === "number"
        ? [fmt(v)]
        : [`${fmt((v as ScaleValue).x ?? 1)} ${fmt((v as ScaleValue).y ?? 1)}`],
    varRef: (s) =>
      s.replace(
        /scale\(([^)]+)\)/,
        (_, s: string) => `scale(var(--an-scale, ${s}))`,
      ),
  },
  rotate: {
    css: "transform",
    waapi: "transform",
    vars: ["--an-rotate"],
    identity: 0,
    transformOrder: 2,
    render: (v) =>
      typeof v === "number" ? `rotate(${fmt(v)}deg)` : `rotate(${v})`,
    varValues: (v) =>
      typeof v === "number" ? [`${fmt(v)}deg`] : [String(v)],
    varRef: (s) =>
      s.replace(
        /rotate\(([^)]+)\)/,
        (_, a: string) => `rotate(var(--an-rotate, ${a}))`,
      ),
  },
  filter: {
    css: "filter",
    waapi: "filter",
    vars: ["--an-blur"],
    identity: { blur: 0, brightness: 1 },
    render: (v) => {
      const f = v as FilterValue;
      return `blur(${len(f.blur, 0)}) brightness(${fmt(f.brightness ?? 1)})`;
    },
    varValues: (v) => [len((v as FilterValue).blur, 0)],
    varRef: (s) =>
      s.replace(
        /blur\(([^)]+)\)/,
        (_, b: string) => `blur(var(--an-blur, ${b}))`,
      ),
  },
  "clip-path": {
    css: "clip-path",
    waapi: "clipPath",
    vars: ["--an-clip"],
    identity: "inset(0)",
    render: (v) => v as string,
    varValues: (v) => [String(v)],
    varRef: wholeVar("--an-clip"),
  },
  "stroke-dashoffset": {
    css: "stroke-dashoffset",
    waapi: "strokeDashoffset",
    vars: ["--an-dash"],
    identity: 0,
    // "length" passes through as the string: the runtime length is
    // measured at play time (step 5, §11); the declarative path can
    // never express it, so draw-in is WAAPI-only (§4.3).
    render: (v) => v as number | string,
    varValues: (v) => [String(v)],
    varRef: wholeVar("--an-dash"),
  },
  tilt: {
    css: "transform",
    waapi: "transform",
    vars: [
      "--an-from-tilt-x", "--an-to-tilt-x",
      "--an-from-tilt-y", "--an-to-tilt-y",
      "--an-perspective",
      "--an-from-depth", "--an-to-depth",
    ],
    identity: { x: 0, y: 0, depth: 0 },
    transformOrder: 0,
    render: (v) => renderTiltTransform(v as TiltValue),
    varValues: (v) => tiltVarValues(v as TiltValue, v as TiltValue),
    allVarValues: (from, to) =>
      tiltVarValues(from as TiltValue, to as TiltValue),
    varRef: (s) => tiltVarRef(s, "from"),
    varRefTo: (s) => tiltVarRef(s, "to"),
  },
};

/** Transform primitives in the locked order (spec §4.1): tilt, translate, rotate, scale. */
export const TRANSFORM_DEFS = [
  PRIMITIVES.tilt,
  PRIMITIVES.translate,
  PRIMITIVES.rotate,
  PRIMITIVES.scale,
] as const;

/** Tilt variable values, parallel to `PRIMITIVES.tilt.vars` (#108). */
function tiltVarValues(from: TiltValue, to: TiltValue): string[] {
  return [
    `${fmt(from.x ?? 0)}deg`, `${fmt(to.x ?? 0)}deg`,
    `${fmt(from.y ?? 0)}deg`, `${fmt(to.y ?? 0)}deg`,
    `${fmt(from.perspective ?? to.perspective ?? 1000)}px`,
    `${fmt(from.depth ?? 0)}px`, `${fmt(to.depth ?? 0)}px`,
  ];
}

/** Rewrite a tilt transform fragment to read its from/to variables. */
function tiltVarRef(s: string, side: "from" | "to"): string {
  return s
    .replace(/perspective\(([^)]+)\)/, (_, p: string) =>
      `perspective(var(--an-perspective, ${p}))`)
    .replace(/, ([^,()]+)\) rotateX/, (_, d: string) =>
      `, var(--an-${side}-depth, ${d})) rotateX`)
    .replace(/rotateX\(([^)]+)\)/, (_, a: string) =>
      `rotateX(var(--an-${side}-tilt-x, ${a}))`)
    .replace(/rotateY\(([^)]+)\)/, (_, a: string) =>
      `rotateY(var(--an-${side}-tilt-y, ${a}))`);
}

/**
 * The locked 3D transform (spec §4.1, #108):
 * `perspective() translate3d() rotateX() rotateY() [rotate()] [scale()]`.
 * Translate/rotate/scale fragments are included only when those
 * primitives are present, mirroring the 2D merge.
 */
export function renderTiltTransform(
  tilt: TiltValue,
  translate?: TranslateValue,
  rotate?: PrimitiveValue,
  scale?: PrimitiveValue,
): string {
  const parts = [
    `perspective(${fmt(tilt.perspective ?? 1000)}px)`,
    `translate3d(${len(translate?.x, 0)}, ${len(translate?.y, 0)}, ${fmt(tilt.depth ?? 0)}px)`,
    `rotateX(${fmt(tilt.x ?? 0)}deg)`,
    `rotateY(${fmt(tilt.y ?? 0)}deg)`,
  ];
  if (rotate !== undefined) parts.push(PRIMITIVES.rotate.render(rotate) as string);
  if (scale !== undefined) parts.push(PRIMITIVES.scale.render(scale) as string);
  return parts.join(" ");
}

/** The primitive for a WAAPI property name (or `undefined`). */
export function primitiveByWaapi(waapi: string): PrimitiveDef | undefined {
  for (const def of Object.values(PRIMITIVES)) {
    if (def.waapi === waapi) return def;
  }
  return undefined;
}

/** The primitive for a CSS property name (or `undefined`). Transform properties share one name — use `TRANSFORM_DEFS` for those. */
export function primitiveByCss(css: string): PrimitiveDef | undefined {
  for (const def of Object.values(PRIMITIVES)) {
    if (def.css === css && def.transformOrder === undefined) return def;
  }
  return undefined;
}
