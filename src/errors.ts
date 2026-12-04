// AniminError (spec §3.4): every failure names the field and the fix.
//
// Message format, single line, always:
//   <field>: <problem>. <fix>.
// The class name supplies the "AniminError: " prefix when the error is
// thrown (String(err) === "AniminError: duration: ..."), so the message
// itself does not repeat it.
import type { AniminErrorCode, AniminErrorFields } from "./types";

export function renderReceived(value: unknown): string {
  if (value === undefined) return "undefined";
  try {
    const s = JSON.stringify(value);
    if (s === undefined) return String(value);
    return s.length > 80 ? s.slice(0, 77) + "..." : s;
  } catch {
    return String(value);
  }
}

export class AniminError extends Error {
  // Assigned in the constructor via Object.assign (see below).
  code!: AniminErrorCode;
  field!: string;
  received!: unknown;
  expected!: string;
  fix!: string;

  constructor(fields: AniminErrorFields & { problem?: string }) {
    const problem =
      fields.problem ??
      `expected ${fields.expected}, got ${renderReceived(fields.received)}`;
    const fix = /[.!?]$/.test(fields.fix) ? fields.fix : fields.fix + ".";
    super(`${fields.field}: ${problem}. ${fix}`);
    // The public fields (code/field/received/expected/fix) plus the name.
    // `problem` rides along as an own property when given; it is not
    // part of the public shape (§3.4) and JSON.stringify skips it when
    // undefined.
    Object.assign(this, fields, { name: "AniminError", fix });
  }
}

/** Levenshtein edit distance — for "did you mean" suggestions. Single-row DP. */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[n];
}

/** Closest candidate within distance 3, else null. */
export function closestMatch(word: string, candidates: readonly string[]): string | null {
  let best: string | null = null;
  let bestDist = 4;
  for (const c of candidates) {
    const d = editDistance(word, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}
