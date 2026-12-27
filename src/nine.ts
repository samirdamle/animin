// Nine-point directions (spec §8.6, #155): one vocabulary, three
// semantics — origin point, travel direction, reveal front.
// Grid: first letter vertical (t/m/b), second horizontal (l/c/r).
//   tl tc tr / ml mc mr / bl bc br
// mc = true centre; tc = centre of the top edge. Old edge words stay
// valid travel spellings: top=tc, bottom=bc, left=ml, right=mr.

/** Point coordinates: [x, y] each -1 | 0 | 1. */
export const NINE: Record<string, readonly [number, number]> = {
  tl: [-1, -1], tc: [0, -1], tr: [1, -1],
  ml: [-1, 0], mc: [0, 0], mr: [1, 0],
  bl: [-1, 1], bc: [0, 1], br: [1, 1],
};

const WORDS: Record<string, string> = {
  top: "tc", bottom: "bc", left: "ml", right: "mr",
};

/** Normalise a direction/origin value to a nine-point code, if it is one. */
export function nineCode(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const lower = v.toLowerCase();
  if (lower in NINE) return lower;
  return WORDS[lower];
}

/** True for a travel direction: eight points (mc = no travel) or an edge word. */
export function isTravel(v: unknown): boolean {
  const code = nineCode(v);
  return code !== undefined && code !== "mc";
}

/**
 * Unit travel vector toward the point. Diagonal components are
 * 1/√2 each, so Euclidean distance matches cardinal travel.
 */
export function travelVector(v: unknown): readonly [number, number] | undefined {
  const code = nineCode(v);
  if (code === undefined || code === "mc") return undefined;
  const [x, y] = NINE[code];
  const s = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1;
  return [x * s, y * s];
}

/** Origin code → CSS transform-origin percentages; other strings pass through. */
export function originCss(v: string): string {
  const code = nineCode(v);
  if (code === undefined) return v;
  const [x, y] = NINE[code];
  return `${(x + 1) * 50}% ${(y + 1) * 50}%`;
}
