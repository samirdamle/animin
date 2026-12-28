// Gallery runtime wiring (demo spec §3.2, §6.1; step D4; #91 single panel).
//
// The tiles are server-rendered by scripts/gallery.mjs from
// presets.json. One shared panel drives all 18 tiles: the panel is a
// single DOM node that lives in the left column at ≥ 1100 px and in
// the bottom sheet below it — reparented by matchMedia, so there is
// exactly one panel and one shared state, never two copies that could
// disagree. The fixed bottom bar (Controls + Play + readout) is the
// panel's mobile handle: it shows only while the gallery is in view.
//
// The shown config is the source of truth: Play parses each tile's
// <code> text — what you see is what runs. Each tile owns its
// instance: replaying cancels the previous animation on that sample
// (§5.3 interrupt "cancel" is the default).
//
// Shared control state (#86, moved into the panel by #91): duration,
// distance, stagger gap, delay, easing, Mode, and Direction are ONE
// state for the whole gallery. Changing any of them in the panel
// writes the shared state first, then re-renders all 18 tiles (shown
// code; Direction also swaps the Directional fade tile's preset /
// sets the Wipe edge / Shake axis). The panel defaults are applied
// on load (#134): the shared state starts at duration 4000 ms,
// distance 100 px, gap 320 ms — matching the rendered slider
// positions, readouts, and shown configs — while delay, easing,
// Mode, and Direction start unset (no push-button group pressed).
//
// Loop owns repetition (#91): in the gallery, no preset repeats on its
// own. The tile code never carries `iterations` (scripts/gallery.mjs
// strips it at render); a Loop-on run adds `repeat: "forever"` at
// run time, a Loop-off run plays once. Turning Loop on starts all
// tiles looping at once (there is no Play while Loop is on, so the
// toggle is the only way to start them); turning it off cancels the
// running loops and the tiles return to rest.
//
// Auto-play (#100, reversing #91's "sliders never replay"): every panel
// change replays all 18 tiles. Sliders replay on release (the `change`
// event) — the shown code still updates live on `input` while dragging,
// but the motion waits for the thumb to lift, so a drag does not fire
// dozens of runs. Push buttons (easing, Mode, Direction) replay
// immediately on tap, as before. A replay cancels any in-flight run
// first; with Loop on, a change restarts the loops with the new values.
// Reduced motion is never overridden: while it is on, panel changes
// update the code but do not replay.
//
// At-rest identity (§6.1): with every control at its starting position
// the shown config is `{ preset, ...defaults }` minus `iterations`,
// with the applied panel defaults (#134) written over duration (every
// tile), distance, and gap where they apply. Returning a slider to
// its default keeps that key — it is the state. `delay` is present
// only above 0, `mode` only when
// flipped from the tile's natural direction (rendered as
// `data-natural` on the tile). Direction is a defaults key on "key"
// tiles (Directional fade, Wipe, gradient-fade, page-turn, shake), so returning to the
// starting direction
// restores the default value instead of deleting the key.
//
// 18 tiles for 17 presets (#150): plain Fade and Directional fade are
// separate tiles over `fade`; Direction sets the `direction` key.
// Page-turn (#110) Direction sets its hinge edge (left/right only,
// up/down ignored). Shake (#115) follows all
// four directions: Up/Down shake vertically, Left/Right horizontally.

import {
  animin,
  resolveEasing,
  stringifyEffect,
  type AnimationConfig,
} from "@samirdamle/animin";
// PRESETS is imported as a USED value, not a bare side-effect import:
// the package declares "sideEffects": false, so esbuild silently drops
// `import "@samirdamle/animin/presets"` and the bundle then throws
// "expected a known preset name" on the first preset call — caught by
// scripts/smoke-demo.mjs. Importing the catalogue array pulls all 17
// preset modules into the graph, and each self-registers on import.
import { PRESETS } from "@samirdamle/animin/presets";
import { isDebug, isReducedMotion, motionConfig } from "./chrome";
import { degraded, staggerOffset, totalDuration } from "./timing";

/** The gallery card count (demo spec §3.2, #150): 17 presets + 1
 *  Directional fade tile = 18 cards. test/demo.test.ts
 *  cross-checks this against `renderGallery`, so drift fails loudly
 *  instead of shipping a short gallery. */
export const GALLERY_CARD_COUNT = 18;

/** Cascade between tile starts on a Play / Loop-on replay (§6.1, #91):
 *  40 ms is a feel judgement — a one-line change if Samir's eye
 *  disagrees. */
export const PLAY_CASCADE_MS = 40;

/** The element a card's preset animates (demo spec §6.1). */
export function sampleElement(card: Element): Element | null {
  const drawIn = card.querySelector(".sample-svg path");
  if (drawIn) return drawIn;
  const assemble = card.querySelector(".assemble-sample");
  if (assemble) return assemble;
  return (
    card.querySelector(".sample-square") ??
    card.querySelector(".sample-marquee")
  );
}

/** Parse the config the card shows. Returns null when it does not parse
 *  (build-generated JSON — this should never happen; the button then
 *  does nothing rather than running a wrong config). */
export function cardShownConfig(card: Element): AnimationConfig | null {
  const code = card.querySelector(".card-config");
  if (!code?.textContent) return null;
  try {
    return JSON.parse(code.textContent) as AnimationConfig;
  } catch {
    return null;
  }
}

/** Write a config back to the card's shown `<pre>` (compact JSON, as
 *  rendered) and its collapsed one-line preview (#99), so both states
 *  always show the same config. Every control change goes through
 *  here — the code is the source of truth, so the write IS the state
 *  change. */
export function writeShownConfig(
  card: Element,
  shown: Record<string, unknown>,
): void {
  const json = JSON.stringify(shown);
  const code = card.querySelector(".card-config");
  if (code) code.textContent = json;
  const preview = card.querySelector(".card-config-preview");
  if (preview) preview.textContent = json;
}

/** "4000 ms" / "100 px" — the slider stop readout (mirrors
 *  scripts/gallery.mjs `formatControlValue`; the two must agree, and
 *  the render-time value is the test's cross-check). */
export function formatControlValue(key: string, value: number): string {
  return key === "distance" ? `${value} px` : `${value} ms`;
}

/** "ease-in-out" -> "Ease-in-out" (first letter only). */
function labelCase(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Keys synced across all gallery tiles (#86, #91). Direction joined
 *  the shared state in #91 — the per-card exception is retired. Slider
 *  keys are numbers; `easing` is a built-in name; `mode` is the config
 *  value behind the Enter / Exit labels (library Rule M); `direction`
 *  is Up / Down / Left / Right. */
type SharedControlKey =
  | "duration"
  | "distance"
  | "gap"
  | "delay"
  | "easing"
  | "mode"
  | "direction"
  | "origin";

/** Slider keys of the shared state. */
type SharedSliderKey = "duration" | "distance" | "gap" | "delay";

/** One shared control state for the gallery (#86, #91): the values
 *  every tile shows for the synced keys, plus the Loop switch. A key
 *  absent here is unset — the tile shows its own default. The state
 *  holds VALUES, not per-tile defaults: once a value is set, every tile
 *  it applies to shows that value — duration is no longer clamped per
 *  tile (#94: the shared duration stop applies to every tile) —
 *  and there is no per-tile "back to my default" — reload
 *  restores the applied panel defaults (#134). The only key-removing
 *  cases are delay 0 and mode-at-natural, applied to all tiles.
 *  Created fresh per `wireGallery` call, so a re-render starts from
 *  the panel defaults. */
type GallerySharedState = {
  // Duration/distance/gap start set to the applied panel defaults
  // (#134) and are never unset — there is no reset.
  duration: number;
  distance: number;
  gap: number;
  delay?: number;
  easing?: string;
  mode?: "enter" | "exit";
  direction?: string;
  origin?: string;
  loop: boolean;
  swing?: boolean;
  repeat?: number;
};

/** Apply one shared key to one tile (#86, #91): write the value into
 *  the shown config (through `writeShownConfig`, so the code stays the
 *  source of truth). A control that does not apply to this tile is
 *  skipped — the tile's config is untouched for that key. Applicability
 *  comes from the tile's rendered data attributes (scripts/gallery.mjs
 *  is the single source): `data-uses-distance` / `data-has-gap` say
 *  whether the distance / gap keys apply, `data-natural` says whether
 *  `mode` has an effect, and `data-direction-kind` + `data-direction-map`
 *  (JSON) say how a Direction value lands on the tile. Duration is not
 *  clamped per tile (#94): the shared duration stop applies to every
 *  tile, so the code always shows the shared value. */
function applySharedKey(
  card: Element,
  shared: GallerySharedState,
  key: SharedControlKey,
): void {
  const config = cardShownConfig(card);
  if (!config) return;
  const shown: Record<string, unknown> = { ...config };
  if (
    key === "duration" ||
    key === "distance" ||
    key === "gap" ||
    key === "delay"
  ) {
    const value = shared[key];
    if (value === undefined) return;
    const data = (card as HTMLElement).dataset;
    if (key === "distance" && data.usesDistance !== "true") return;
    if (key === "gap" && data.hasGap !== "true") return;
    // Duration is not clamped per tile (#94): the shared stop is
    // the applied value, exactly as shown.
    if (key === "delay" && value === 0) delete shown.delay;
    else shown[key] = value;
    writeShownConfig(card, shown);
    return;
  }
  if (key === "easing") {
    const value = shared.easing;
    if (value === undefined) return;
    shown.easing = value;
    writeShownConfig(card, shown);
    return;
  }
  if (key === "mode") {
    const value = shared.mode;
    if (value === undefined) return;
    const natural = (card as HTMLElement).dataset.natural ?? "none";
    if (natural !== "enter" && natural !== "exit") return;
    if (value === natural) delete shown.mode;
    else shown.mode = value;
    // The panel duration is always set (#134 applied default), so a
    // Mode flip never swaps it (#119's panel-set rule) — the flipped
    // tile runs at the panel duration. Shown code == run.
    writeShownConfig(card, shown);
    return;
  }
  if (key === "origin") {
    if (shared.origin === undefined) return;
    shown.origin = shared.origin;
    writeShownConfig(card, shown);
    return;
  }
  // direction — a missing key or an explicit null (page-turn's up/down) means the direction is unsupported: the
  // tap leaves the tile's config untouched.
  const dir = shared.direction;
  if (dir === undefined) return;
  const kind = (card as HTMLElement).dataset.directionKind ?? "";
  if (!kind) return;
  let map: Record<string, string | null> | null = null;
  try {
    map = JSON.parse(
      (card as HTMLElement).dataset.directionMap ?? "null",
    ) as Record<string, string | null> | null;
  } catch {
    return;
  }
  const value = map?.[dir];
  if (value === undefined || value === null) return;
  shown.direction = value;
  writeShownConfig(card, shown);
}

/** Write one shared key, then re-render every tile with it (#86).
 *  The panel is the only writer, so nothing here replays — the caller
 *  decides when (#100: sliders replay on release, push buttons
 *  immediately). */
function syncSharedKey(
  cards: Element[],
  shared: GallerySharedState,
  key: SharedControlKey,
): void {
  for (const card of cards) applySharedKey(card, shared, key);
  renderAllDebugBlocks(cards, shared);
}

/** Set every push button's pressed state in the panel from the shared
 *  state. At rest (a key unset) no button in its group is pressed —
 *  the panel shows the shared state, and an unset key has no value to
 *  show as pressed. */
function syncPanelPressed(
  panel: Element,
  shared: GallerySharedState,
): void {
  for (const button of Array.from(
    panel.querySelectorAll<HTMLButtonElement>("[data-panel-easing]"),
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.panelEasing === shared.easing),
    );
  }
  for (const button of Array.from(
    panel.querySelectorAll<HTMLButtonElement>("[data-panel-mode]"),
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.panelMode === shared.mode),
    );
  }
  for (const button of Array.from(
    panel.querySelectorAll<HTMLButtonElement>("[data-panel-direction]"),
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.panelDirection === shared.direction),
    );
  }
  for (const button of Array.from(
    panel.querySelectorAll<HTMLButtonElement>("[data-panel-origin]"),
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.panelOrigin === shared.origin),
    );
  }
  const loop = panel.querySelector<HTMLButtonElement>("[data-panel-loop]");
  loop?.setAttribute("aria-pressed", String(shared.loop));
  const swing = panel.querySelector<HTMLButtonElement>("[data-panel-swing]");
  swing?.setAttribute("aria-pressed", String(shared.swing === true));
  for (const button of Array.from(
    panel.querySelectorAll<HTMLButtonElement>("[data-panel-repeat]"),
  )) {
    button.setAttribute(
      "aria-pressed",
      String(Number(button.dataset.panelRepeat) === shared.repeat),
    );
  }
}

/** Play is visible only while Loop is off (§6.1, #91) — both the
 *  panel's button and the bottom bar's (same attribute, two buttons). */
function syncPlayVisibility(
  root: ParentNode,
  shared: GallerySharedState,
): void {
  for (const button of Array.from(
    root.querySelectorAll<HTMLElement>("[data-panel-play]"),
  )) {
    button.hidden = shared.loop;
  }
}

/** The bottom bar readout (§6.1, #91): the shared duration (the
 *  applied 4000 ms default until moved, #134) and easing once set —
 *  and "Looping" while Loop is on, when Play is hidden and the bar
 *  shows the looping state instead. */
function syncBarReadout(
  readout: Element | null,
  shared: GallerySharedState,
): void {
  if (!readout) return;
  if (shared.loop) {
    readout.textContent = "Looping";
    return;
  }
  const parts: string[] = [
    formatControlValue("duration", shared.duration),
  ];
  if (shared.easing !== undefined) parts.push(labelCase(shared.easing));
  readout.textContent = parts.join(" · ");
}

/** Run one tile's shown config on its sample. Repetition is panel
 *  state, never preset data (#91): Loop on adds `repeat:
 *  "infinite"` at run time; Loop off bounds the presets whose
 *  defaults repeat forever (float / spin / marquee / ken-burns) to a
 *  single iteration — the shown config never carries `iterations`,
 *  so a Loop-off run plays once. A finite preset count (pulse's 2)
 *  is the preset's shape, not repetition, and is left alone: the
 *  gallery shows each preset with the panel defaults applied (§3.2, #134), and the panel's
 *  Loop state stays the sole source of repetition. Returns the
 *  animation so the caller can cancel it (Loop off / reduced motion
 *  on) — for assemble that is the first child's animation; the whole
 *  run is cancelled through getAnimations() (see cancelAll). */
/** The config a run of this tile passes to animin() right now: the
 *  shown config plus the panel additions (motion switch, Loop-owned
 *  iterations). One construction site, so the debug block's resolved
 *  config can never drift from the run. */
function resolvedRunConfig(
  card: Element,
  shared: GallerySharedState,
): AnimationConfig | null {
  const config = cardShownConfig(card);
  if (!config) return null;
  const preset = PRESETS.find((p) => p.name === config.preset);
  const repeatsForever =
    (preset?.defaults as Record<string, unknown> | undefined)
      ?.repeat === "forever";
  return {
    ...config,
    ...motionConfig(),
    ...(shared.swing !== undefined ? { swing: shared.swing } : {}),
    ...(shared.loop
      ? { repeat: "forever" as const }
      : shared.repeat !== undefined
        ? { repeat: shared.repeat }
        : repeatsForever
          ? { repeat: 1 as const }
          : {}),
  };
}

// --- Debug blocks (#125, #131) -------------------------------------------
// Below each tile's code snippet: verification first, effective CSS
// second. WAAPI generates no CSS code — the gallery run is a live
// Animation object, and computed `animation-name` reads `none` — so
// nothing here fakes a stylesheet. The verify lines assert the
// current config against the last run's live objects
// (effect.getTiming()/getKeyframes(), inline `--an-*` vars): a panel
// change that has not replayed yet, or a compiler/wiring defect,
// reads as a visible ✗. The CSS block renders that same live run as
// CSS text (animation-* longhands + @keyframes from the live timing
// and keyframes, curated getComputedStyle declarations) for eye
// review, labelled as a rendering. Snapshot at run start, refreshed
// on finish/cancel; computed values are at that moment, not ticking.
type DebugRun = {
  config: AnimationConfig;
  animations: Animation[];
};
const debugRuns = new WeakMap<Element, DebugRun>();

function debugBlock(card: Element): HTMLElement | null {
  return card.querySelector<HTMLElement>(".card-debug");
}

function ensureDebugBlock(card: Element): HTMLElement | null {
  const existing = debugBlock(card);
  if (existing) return existing;
  const code = card.querySelector(".card-config");
  if (!code) return null;
  const block = document.createElement("pre");
  block.className = "card-debug";
  block.hidden = !isDebug();
  code.after(block);
  return block;
}

function describeTarget(el: Element | null): string {
  if (!el) return "unknown";
  const cls = el.getAttribute("class");
  return cls ? `${el.tagName.toLowerCase()}.${cls.split(" ").join(".")}` : el.tagName.toLowerCase();
}

/** A config time (`8000`, `"8000ms"`, `"8s"`) in milliseconds. */
function parseMs(value: unknown): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return undefined;
  const match = /^([\d.]+)(ms|s)?$/.exec(value.trim());
  if (!match) return undefined;
  return Number(match[1]) * (match[2] === "s" ? 1000 : 1);
}

const TIMING_DIRECTIONS = new Set([
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
]);

type ExpectedTiming = {
  duration: number;
  delay: number;
  easingName: string;
  easing: string;
  repeat: number | "infinite";
  direction: string;
  fill: string;
};

/** What the config asks the live run to be, per the spec's timing
 *  rules (§4.3, §12): preset defaults under config values, assemble
 *  children staggered by `gap`, reduced-motion `instant` collapsing
 *  to a 0 ms end-state run. The timing derivation reads through the
 *  demo timing module (demo/src/timing.ts) — duration via
 *  `totalDuration`, the assemble stagger via `staggerOffset`, the
 *  instant collapse via `degraded` — so the verify lines check the
 *  live run against the same rules the player uses, not a second copy
 *  of them. Derived from the config and the preset catalogue only —
 *  never from the compiler's output, so the verify lines are an
 *  independent check, not a tautology. */
function expectedTiming(
  config: AnimationConfig,
  index: number,
): ExpectedTiming {
  const preset = PRESETS.find((p) => p.name === config.preset);
  const defaults = (preset?.defaults ?? {}) as Record<string, unknown>;
  const instant = config.reducedMotion === "instant";
  const assemble = config.preset === "assemble" && !config.effects;
  const gap = parseMs(config.gap) ?? parseMs(defaults.gap) ?? 80;
  const easingName = String(config.easing ?? defaults.easing ?? "smooth");
  // The instant collapse is the timing module's `degraded`: duration
  // 0, iterations 1, direction normal, a `none` fill becomes
  // `forwards`. Non-instant configs pass through untouched. The cast
  // is safe: degrading an AnimationConfig returns an AnimationConfig.
  const effective = instant
    ? (degraded(config, "instant") as AnimationConfig)
    : config;
  const direction =
    (effective.swing ?? defaults.swing) === true ? "alternate" : "normal";
  const fill = String(effective.fill ?? "both");
  return {
    duration: totalDuration({ ...effective, delay: 0, repeat: 1 }),
    delay: (parseMs(effective.delay) ?? 0) + (assemble ? staggerOffset(index, gap) : 0),
    easingName,
    easing: resolveEasing(easingName),
    repeat: ((effective.repeat ?? defaults.repeat ?? 1) === "forever"
      ? "infinite"
      : (effective.repeat ?? defaults.repeat ?? 1)) as number | "infinite",
    direction,
    fill,
  };
}

function kebab(prop: string): string {
  return prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function fmtIterations(value: unknown): string {
  return value === Infinity || value === "infinite"
    ? "infinite"
    : String(value);
}

/** One animation's verify lines: config → live, ✓/✗ per field. */
function verifyLines(
  config: AnimationConfig,
  anim: Animation,
  index: number,
): string[] {
  const expected = expectedTiming(config, index);
  const effect = anim.effect as KeyframeEffect | null;
  const timing = (effect?.getTiming() ?? {}) as Record<string, unknown>;
  const keyframes = (effect?.getKeyframes() ?? []) as Array<
    Record<string, unknown>
  >;
  const target = effect?.target ?? null;
  const style =
    target instanceof HTMLElement || target instanceof SVGElement
      ? target.style
      : null;
  const line = (ok: boolean, text: string) => `${ok ? "✓" : "✗"} ${text}`;
  const lines: string[] = [];
  lines.push(
    line(
      timing.duration === expected.duration,
      `duration ${expected.duration}ms → ${String(timing.duration)}ms`,
    ),
  );
  lines.push(
    line(
      (timing.delay ?? 0) === expected.delay,
      `delay ${expected.delay}ms → ${String(timing.delay ?? 0)}ms`,
    ),
  );
  // Easing lives on the keyframes (§4.3, #94); animation-level is
  // linear. Every segment but the last stop carries it.
  const segmentEasings = keyframes
    .slice(0, -1)
    .map((kf) => String(kf.easing ?? timing.easing ?? ""));
  const liveEasing = segmentEasings[0] ?? String(timing.easing ?? "");
  const easingOk =
    segmentEasings.length > 0
      ? segmentEasings.every((e) => e === expected.easing)
      : liveEasing === expected.easing;
  lines.push(
    line(
      easingOk,
      `easing ${expected.easingName} → ${liveEasing} (on keyframes)`,
    ),
  );
  lines.push(
    line(
      fmtIterations(timing.iterations ?? 1) ===
        fmtIterations(expected.repeat),
      `iterations ${fmtIterations(expected.repeat)} → ${fmtIterations(timing.iterations ?? 1)}`,
    ),
  );
  lines.push(
    line(
      (timing.direction ?? "normal") === expected.direction,
      `direction ${expected.direction} → ${String(timing.direction ?? "normal")}`,
    ),
  );
  lines.push(
    line(
      (timing.fill ?? "none") === expected.fill,
      `fill ${expected.fill} → ${String(timing.fill ?? "none")}`,
    ),
  );
  const offsets = keyframes.map((kf, i) =>
    typeof kf.offset === "number"
      ? kf.offset
      : keyframes.length > 1
        ? i / (keyframes.length - 1)
        : 0,
  );
  const props = [
    ...new Set(
      keyframes.flatMap((kf) =>
        Object.keys(kf).filter(
          (k) =>
            k !== "offset" &&
            k !== "computedOffset" &&
            k !== "easing" &&
            k !== "composite",
        ),
      ),
    ),
  ].map(kebab);
  lines.push(
    line(
      keyframes.length >= 2 && offsets[0] === 0 && offsets.at(-1) === 1,
      `keyframes ${keyframes.length} stops @ ${offsets.map((o) => `${Math.round(o * 100)}%`).join(" ")} (${props.join(", ")})`,
    ),
  );
  const inlineDuration = style?.getPropertyValue("--an-duration") ?? "";
  const inlineEasing = style?.getPropertyValue("--an-easing") ?? "";
  lines.push(
    line(
      inlineDuration === `${expected.duration}ms` &&
        inlineEasing === expected.easing,
      `inline --an-duration ${inlineDuration || "(missing)"}, --an-easing ${inlineEasing || "(missing)"}`,
    ),
  );
  if (config.origin !== undefined) {
    const origin = style?.getPropertyValue("transform-origin") ?? "";
    lines.push(
      line(
        origin === config.origin,
        `origin ${config.origin} → ${origin || "(missing)"}`,
      ),
    );
  }
  lines.push(`state: ${anim.playState}`);
  return lines;
}

/** Curated computed properties shown in the effective-CSS rendering
 *  (#131): the animation-adjacent surface, not all ~300 properties. */
const COMPUTED_PROPS = [
  "transition-property",
  "transition-duration",
  "transition-timing-function",
  "transition-delay",
  "opacity",
  "transform",
  "translate",
  "rotate",
  "scale",
  "filter",
  "clip-path",
  "transform-origin",
  "transform-box",
  "background",
  "background-color",
  "color",
  "visibility",
  "will-change",
];

/** One animation rendered as CSS text from its live timing/keyframes
 *  plus the target's computed style. The name is a labelled
 *  placeholder — WAAPI animations are unnamed; no stylesheet rule
 *  with this name exists. */
function effectiveCss(anim: Animation, index: number, total: number): string {
  const effect = anim.effect as KeyframeEffect | null;
  const timing = (effect?.getTiming() ?? {}) as Record<string, unknown>;
  const keyframes = (effect?.getKeyframes() ?? []) as Array<
    Record<string, unknown>
  >;
  const target = effect?.target ?? null;
  const name = total > 1 ? `waapi-live-${index + 1}` : "waapi-live";
  const easing =
    (keyframes[0]?.easing as string | undefined) ??
    String(timing.easing ?? "linear");
  const lines: string[] = [
    `${describeTarget(target)} {`,
    `  animation-name: ${name}; /* placeholder: WAAPI animations are unnamed */`,
    `  animation-duration: ${String(timing.duration)}ms;`,
    `  animation-delay: ${String(timing.delay ?? 0)}ms;`,
    `  animation-timing-function: ${easing};`,
    `  animation-iteration-count: ${fmtIterations(timing.iterations ?? 1)};`,
    `  animation-direction: ${String(timing.direction ?? "normal")};`,
    `  animation-fill-mode: ${String(timing.fill ?? "none")};`,
    `  animation-play-state: ${anim.playState};`,
  ];
  const view = target?.ownerDocument?.defaultView;
  if (target && view) {
    const computed = view.getComputedStyle(target as Element);
    for (const prop of COMPUTED_PROPS) {
      const value = computed.getPropertyValue(prop);
      if (value) lines.push(`  ${prop}: ${value};`);
    }
  }
  if (target instanceof HTMLElement || target instanceof SVGElement) {
    for (let i = 0; i < target.style.length; i++) {
      const prop = target.style.item(i);
      if (prop.startsWith("--an-")) {
        lines.push(`  ${prop}: ${target.style.getPropertyValue(prop)};`);
      }
    }
  }
  lines.push("}", `@keyframes ${name} {`);
  keyframes.forEach((kf, i) => {
    const offset =
      typeof kf.offset === "number"
        ? kf.offset
        : keyframes.length > 1
          ? i / (keyframes.length - 1)
          : 0;
    const decls = Object.entries(kf)
      .filter(
        ([k]) =>
          k !== "offset" &&
          k !== "computedOffset" &&
          k !== "easing" &&
          k !== "composite",
      )
      .map(([k, v]) => `${kebab(k)}: ${String(v)};`);
    if (kf.easing !== undefined) {
      decls.push(`animation-timing-function: ${String(kf.easing)};`);
    }
    lines.push(`  ${Math.round(offset * 100)}% { ${decls.join(" ")} }`);
  });
  lines.push("}");
  return lines.join("\n");
}

/** The whole debug block text for a run: verify lines first,
 *  effective-CSS rendering second (#131). Exported for tests. */
export function debugBlockText(
  config: AnimationConfig,
  animations: Animation[],
): string {
  const sections = animations.map((anim, i) => {
    const heading =
      animations.length > 1
        ? `/* child ${i + 1}: ${describeTarget((anim.effect as KeyframeEffect | null)?.target ?? null)} */\n`
        : "";
    return (
      heading +
      verifyLines(config, anim, i).join("\n") +
      "\n\n" +
      effectiveCss(anim, i, animations.length)
    );
  });
  return (
    "Debug — verify config → live (WAAPI; no CSS generated)\n" +
    sections.join("\n\n")
  );
}

export function renderDebugBlock(
  card: Element,
  shared: GallerySharedState,
): void {
  const block = ensureDebugBlock(card);
  if (!block) return;
  block.hidden = !isDebug();
  const run = debugRuns.get(card);
  if (!run) {
    block.textContent =
      "Debug — verify config → live (WAAPI; no CSS generated)\n/* not run yet */";
    return;
  }
  // Expected values follow the current panel config, so a change
  // that has not replayed yet reads as ✗ against the last run.
  const config = resolvedRunConfig(card, shared) ?? run.config;
  block.textContent = debugBlockText(config, run.animations);
}

function renderAllDebugBlocks(
  cards: Element[],
  shared: GallerySharedState,
): void {
  for (const card of cards) renderDebugBlock(card, shared);
}

function runTile(
  card: Element,
  shared: GallerySharedState,
  running: Map<Element, Animation>,
): void {
  const config = resolvedRunConfig(card, shared);
  const sample = sampleElement(card);
  if (!config || !sample) return;
  const before =
    typeof sample.getAnimations === "function"
      ? new Set(sample.getAnimations({ subtree: true }))
      : new Set<Animation>();
  const anim = animin(sample, config);
  running.set(card, anim);
  // The animations this run created (assemble fans out over children);
  // stale finished runs from earlier plays are excluded by the diff.
  let created: Animation[] = [anim];
  if (typeof sample.getAnimations === "function") {
    const fresh = sample
      .getAnimations({ subtree: true })
      .filter((a) => !before.has(a));
    if (fresh.length > 0) created = fresh;
  }
  debugRuns.set(card, { config, animations: created });
  // Snapshot semantics (#131): refresh the block when the run ends so
  // state/computed values read finished/idle, not stale running. The
  // identity guard keeps a stale run's async cancel from overwriting
  // a newer run's block.
  for (const createdAnim of created) {
    const refresh = () => {
      if (debugRuns.get(card)?.animations === created) {
        renderDebugBlock(card, shared);
      }
    };
    createdAnim.addEventListener("finish", refresh);
    createdAnim.addEventListener("cancel", refresh);
  }
  renderDebugBlock(card, shared);
}

function clearPending(timers: number[]): void {
  for (const timer of timers) window.clearTimeout(timer);
  timers.length = 0;
}

/** Replay all tiles at once, in tile order (DOM order) with a fixed
 *  40 ms cascade between starts (§6.1, #91): tile i starts at i × 40
 *  ms, so the first tile fires at once (synchronously, not through a
 *  0 ms timer — the click must act immediately) and the rest stagger.
 *  A new call cancels any cascade still pending AND any run still in
 *  flight before the new run starts (#100: cancel-then-play, so two
 *  runs never overlap on a tile — including tiles whose cascade start
 *  has not fired yet, whose previous run is still going). Reduced
 *  motion is never overridden (#100): while it is on, a panel change
 *  updates the code but this replay does not happen. */
function playAll(
  cards: Element[],
  shared: GallerySharedState,
  running: Map<Element, Animation>,
  timers: number[],
): void {
  if (isReducedMotion()) return;
  cancelAll(cards, running, timers);
  cards.forEach((card, i) => {
    if (i === 0) {
      runTile(card, shared, running);
      return;
    }
    timers.push(
      window.setTimeout(
        () => runTile(card, shared, running),
        i * PLAY_CASCADE_MS,
      ),
    );
  });
}

/** Stop everything the gallery is running: cancel pending cascade
 *  starts and cancel the animations still running. Finished runs are
 *  left alone — a finished tile already sits at its end state, and
 *  cancelling it would pull it back to rest. The cancel reaches every
 *  animation the tile's run created: `animin()` returns only the
 *  first animation, so for assemble (which fans out over its three
 *  child squares) cancelling the returned handle alone would leave
 *  two children looping — `getAnimations({ subtree: true })` on the
 *  sample returns the whole run, children included. The map's handle
 *  is the fallback for an environment without getAnimations. */
function cancelAll(
  cards: Element[],
  running: Map<Element, Animation>,
  timers: number[],
): void {
  clearPending(timers);
  for (const card of cards) {
    const sample = sampleElement(card);
    let cancelled = false;
    if (sample && typeof sample.getAnimations === "function") {
      for (const anim of sample.getAnimations({ subtree: true })) {
        if (anim.playState === "running") {
          anim.cancel();
          cancelled = true;
        }
      }
    }
    if (!cancelled) {
      const anim = running.get(card);
      if (anim && anim.playState === "running") anim.cancel();
    }
  }
  running.clear();
}

export function wireGallery(root: ParentNode = document): void {
  // The tiles are server-rendered from presets.json, but the runtime
  // bundle must register the same catalogue or every Play click throws.
  // This check is the second line of defence after the build-time
  // fail-loud rule (scripts/build-demo.mjs); the PRESETS import itself
  // is the first — see the import comment above.
  const cards = Array.from(root.querySelectorAll(".gallery-card"));
  if (cards.length !== GALLERY_CARD_COUNT) {
    console.warn(
      `gallery: ${cards.length} cards rendered but the gallery has ${GALLERY_CARD_COUNT} cards — the build and the bundle disagree`,
    );
  }
  const panel = root.querySelector<HTMLElement>("[data-gallery-panel]");
  const bar = root.querySelector<HTMLElement>("[data-gallery-bar]");
  const barReadout = root.querySelector("[data-bar-readout]");
  const sheet = root.querySelector<HTMLElement>("[data-gallery-sheet]");
  const scrim = root.querySelector<HTMLElement>("[data-gallery-scrim]");
  const controlsButton = root.querySelector<HTMLButtonElement>(
    "[data-bar-controls]",
  );
  const closeButton = root.querySelector<HTMLButtonElement>(
    "[data-sheet-close]",
  );
  const grabber = root.querySelector<HTMLElement>("[data-sheet-grabber]");

  // One shared control state for the gallery (#86, #91), created fresh
  // per wiring — a re-render starts from the applied panel defaults
  // (#134), matching the rendered sliders and shown configs
  // (scripts/gallery.mjs PANEL_DEFAULTS is the render-time source;
  // these literals are its runtime mirror).
  const shared: GallerySharedState = {
    duration: 4000,
    distance: 100,
    gap: 320,
    loop: false,
  };
  const running = new Map<Element, Animation>();
  const timers: number[] = [];

  // --- Panel placement: one node, two homes (#91). Wide (≥ 1100 px)
  // the panel lives in the sidebar slot; narrow it lives in the sheet
  // slot. Moving the node keeps its wiring and state — there is never
  // a second copy. Crossing to wide closes the sheet.
  const panelSlot = root.querySelector(".gallery-panel-slot");
  const sheetSlot = root.querySelector(".gallery-sheet-slot");
  const mq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1100px)")
      : null;
  let sheetOpen = false;
  function closeSheet(returnFocus: boolean): void {
    if (!sheet || !scrim || !controlsButton) return;
    sheet.hidden = true;
    scrim.hidden = true;
    sheet.style.transform = "";
    controlsButton.setAttribute("aria-expanded", "false");
    sheetOpen = false;
    syncBar();
    if (returnFocus) controlsButton.focus();
  }
  function placePanel(): void {
    if (!panel || !panelSlot || !sheetSlot) return;
    if (mq?.matches) {
      panelSlot.appendChild(panel);
      if (sheetOpen) closeSheet(false);
    } else {
      sheetSlot.appendChild(panel);
    }
  }
  mq?.addEventListener("change", placePanel);
  placePanel();

  // --- Bottom bar visibility (§6.1, #91): the bar shows only while
  // the gallery is in view and the sheet is closed. No
  // IntersectionObserver (jsdom) means always in view — the bar is
  // visible, which is what the tests need.
  const section =
    root.querySelector("#gallery") ?? root.querySelector(".gallery-layout");
  let galleryInView = false;
  function syncBar(): void {
    bar?.classList.toggle("is-visible", galleryInView && !sheetOpen);
  }
  if (typeof IntersectionObserver === "function" && section) {
    const io = new IntersectionObserver((entries) => {
      galleryInView = entries.some((entry) => entry.isIntersecting);
      syncBar();
    });
    io.observe(section);
  } else {
    galleryInView = true;
    syncBar();
  }

  // --- Bottom sheet (§6.1, #91). Opens from the bar's Controls
  // button; closes by Close, scrim tap, Escape, or a downward swipe
  // on the grabber. Play inside the sheet replays without closing it.
  function openSheet(): void {
    if (!sheet || !scrim || !controlsButton) return;
    sheet.hidden = false;
    scrim.hidden = false;
    controlsButton.setAttribute("aria-expanded", "true");
    sheetOpen = true;
    syncBar();
    closeButton?.focus();
  }
  controlsButton?.addEventListener("click", () => {
    if (sheetOpen) closeSheet(true);
    else openSheet();
  });
  closeButton?.addEventListener("click", () => closeSheet(true));
  scrim?.addEventListener("click", () => closeSheet(true));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sheetOpen && panel && document.contains(panel)) {
      closeSheet(true);
    }
  });
  if (grabber && sheet) {
    let swipeStartY: number | null = null;
    let swipeDy = 0;
    grabber.addEventListener("pointerdown", (event) => {
      swipeStartY = event.clientY;
      swipeDy = 0;
      try {
        grabber.setPointerCapture(event.pointerId);
      } catch {
        // No pointer capture (jsdom) — the up handler still closes.
      }
    });
    grabber.addEventListener("pointermove", (event) => {
      if (swipeStartY === null) return;
      swipeDy = Math.max(0, event.clientY - swipeStartY);
      sheet.style.transform = `translateY(${swipeDy}px)`;
    });
    const endSwipe = (): void => {
      if (swipeStartY === null) return;
      const dy = swipeDy;
      swipeStartY = null;
      swipeDy = 0;
      sheet.style.transform = "";
      if (dy > 80) closeSheet(true);
    };
    grabber.addEventListener("pointerup", endSwipe);
    grabber.addEventListener("pointercancel", () => {
      swipeStartY = null;
      swipeDy = 0;
      sheet.style.transform = "";
    });
  }

  // --- Panel wiring (#100). Every change auto-plays: sliders write
  // the shared state and re-render every tile live on `input` (shown
  // code follows the thumb), then replay all tiles on release (the
  // `change` event) — with Loop on that release restarts the loops
  // with the new values. Push buttons write, re-render, and replay
  // all tiles immediately on tap, with the cascade.
  if (panel) {
    for (const slider of Array.from(
      panel.querySelectorAll<HTMLInputElement>("[data-panel-control]"),
    )) {
      const key = slider.dataset.panelControl ?? "";
      if (
        key !== "duration" &&
        key !== "distance" &&
        key !== "gap" &&
        key !== "delay"
      ) {
        continue;
      }
      const sliderKey: SharedSliderKey = key;
      // The input's value is the stop index (#97); the ladder itself
      // is rendered on the input by scripts/gallery.mjs, the single
      // source — the shared state carries the stop's ms/px value.
      const stops = (slider.dataset.panelStops ?? "")
        .split(",")
        .map(Number)
        .filter((stop) => Number.isFinite(stop));
      if (stops.length !== 6) continue;
      const writeSlider = (): void => {
        const index = Math.min(
          stops.length - 1,
          Math.max(0, Math.trunc(Number(slider.value) || 0)),
        );
        shared[sliderKey] = stops[index];
        syncSharedKey(cards, shared, sliderKey);
        const readout = formatControlValue(
          sliderKey,
          shared[sliderKey] as number,
        );
        slider.setAttribute("aria-valuetext", readout);
        const output = panel.querySelector<HTMLOutputElement>(
          `[data-panel-value="${sliderKey}"]`,
        );
        if (output) output.textContent = readout;
        syncBarReadout(barReadout, shared);
      };
      // Dragging updates the shown code live but does not replay;
      // releasing the thumb (`change`) replays all tiles with the
      // new value (#100). The write runs again on release so a
      // `change` without a preceding `input` still lands first.
      slider.addEventListener("input", writeSlider);
      slider.addEventListener("change", () => {
        writeSlider();
        playAll(cards, shared, running, timers);
      });
    }
    for (const button of Array.from(
      panel.querySelectorAll<HTMLButtonElement>("[data-panel-easing]"),
    )) {
      const easing = button.dataset.panelEasing ?? "";
      button.addEventListener("click", () => {
        shared.easing = easing;
        syncSharedKey(cards, shared, "easing");
        syncPanelPressed(panel, shared);
        syncBarReadout(barReadout, shared);
        playAll(cards, shared, running, timers);
      });
    }
    for (const button of Array.from(
      panel.querySelectorAll<HTMLButtonElement>("[data-panel-mode]"),
    )) {
      const dir = button.dataset.panelMode ?? "";
      if (dir !== "enter" && dir !== "exit") continue;
      button.addEventListener("click", () => {
        shared.mode = dir;
        syncSharedKey(cards, shared, "mode");
        syncPanelPressed(panel, shared);
        syncBarReadout(barReadout, shared);
        playAll(cards, shared, running, timers);
      });
    }
    for (const button of Array.from(
      panel.querySelectorAll<HTMLButtonElement>("[data-panel-direction]"),
    )) {
      const dir = button.dataset.panelDirection ?? "";
      if (!/^(tl|tc|tr|ml|mr|bl|bc|br)$/.test(dir)) continue;
      button.addEventListener("click", () => {
        shared.direction = dir;
        syncSharedKey(cards, shared, "direction");
        syncPanelPressed(panel, shared);
        syncBarReadout(barReadout, shared);
        playAll(cards, shared, running, timers);
      });
    }
    for (const button of Array.from(
      panel.querySelectorAll<HTMLButtonElement>("[data-panel-origin]"),
    )) {
      const org = button.dataset.panelOrigin ?? "";
      if (!/^(tl|tc|tr|ml|mc|mr|bl|bc|br)$/.test(org)) continue;
      button.addEventListener("click", () => {
        shared.origin = org;
        syncSharedKey(cards, shared, "origin");
        syncPanelPressed(panel, shared);
        syncBarReadout(barReadout, shared);
        playAll(cards, shared, running, timers);
      });
    }
    const loopButton = panel.querySelector<HTMLButtonElement>(
      "[data-panel-loop]",
    );
    loopButton?.addEventListener("click", () => {
      shared.loop = !shared.loop;
      syncPanelPressed(panel, shared);
      syncPlayVisibility(root, shared);
      syncBarReadout(barReadout, shared);
      // Loop on starts the loops at once (Play is hidden, so the
      // toggle is the only way to start them); Loop off stops the
      // running loops and the tiles return to rest.
      if (shared.loop) playAll(cards, shared, running, timers);
      else cancelAll(cards, running, timers);
      renderAllDebugBlocks(cards, shared);
    });
    const swingButton = panel.querySelector<HTMLButtonElement>(
      "[data-panel-swing]",
    );
    swingButton?.addEventListener("click", () => {
      shared.swing = shared.swing !== true;
      syncPanelPressed(panel, shared);
      playAll(cards, shared, running, timers);
    });
    for (const button of Array.from(
      panel.querySelectorAll<HTMLButtonElement>("[data-panel-repeat]"),
    )) {
      button.addEventListener("click", () => {
        shared.repeat = Number(button.dataset.panelRepeat);
        syncPanelPressed(panel, shared);
        playAll(cards, shared, running, timers);
      });
    }
  }
  // Copy ID (#156): canonical effect-ID string for the tile's current
  // resolved config (panel state included), via stringifyEffect.
  for (const card of cards) {
    const button = card.querySelector<HTMLButtonElement>("[data-copy-id]");
    button?.addEventListener("click", () => {
      const resolved = resolvedRunConfig(card, shared);
      if (!resolved) return;
      const { reducedMotion: _rm, ...idConfig } = resolved;
      void navigator.clipboard?.writeText(stringifyEffect(idConfig));
    });
  }

  // Play — the panel's button and the bottom bar's (same attribute,
  // two buttons, one behaviour): replay all tiles with the cascade.
  for (const button of Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-panel-play]"),
  )) {
    button.addEventListener("click", () => {
      playAll(cards, shared, running, timers);
    });
  }

  // Clicking a tile replays just that tile — every part of it except
  // its code (selecting text must not replay) and its action buttons.
  for (const card of cards) {
    card.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest?.(
          ".card-config, .card-config-preview, .card-actions, .card-debug",
        )
      ) {
        return;
      }
      runTile(card, shared, running);
    });
  }

  // Collapsed code (#99): each tile's Show/Hide code toggle flips only
  // its own tile between the one-line preview and the full <pre>.
  // Independent per tile, no persistence — a fresh load renders every
  // tile collapsed (scripts/gallery.mjs). Copy is untouched: it reads
  // the <pre> text whether hidden or shown.
  for (const card of cards) {
    const toggle = card.querySelector<HTMLButtonElement>(
      "[data-code-toggle]",
    );
    const code = card.querySelector<HTMLElement>(".card-config");
    const preview = card.querySelector<HTMLElement>(
      ".card-config-preview",
    );
    if (!toggle || !code || !preview) continue;
    toggle.addEventListener("click", () => {
      const expand = code.hidden;
      code.hidden = !expand;
      preview.hidden = expand;
      toggle.setAttribute("aria-expanded", String(expand));
      toggle.textContent = expand ? "Hide code" : "Show code";
    });
  }

  // --- Reduced motion (§6.5, #91): while the toggle is on, Loop and
  // Play render disabled — the run would degrade to instant, so the
  // panel must not promise motion it cannot deliver. A run already
  // looping is cancelled (the toggle must mean what it says for the
  // gallery); turning the toggle back off resumes the loops when Loop
  // is on. The initial state comes from isReducedMotion() — the toggle
  // is wired before the gallery in main.ts, so its change event fires
  // before this listener exists. Detached galleries (tests replacing
  // body HTML) ignore later toggle changes.
  function syncReducedState(): void {
    const reduced = isReducedMotion();
    const loopButton = panel?.querySelector<HTMLButtonElement>(
      "[data-panel-loop]",
    );
    if (loopButton) loopButton.disabled = reduced;
    for (const button of Array.from(
      root.querySelectorAll<HTMLButtonElement>("[data-panel-play]"),
    )) {
      button.disabled = reduced;
    }
    if (reduced) cancelAll(cards, running, timers);
    else if (shared.loop) playAll(cards, shared, running, timers);
    renderAllDebugBlocks(cards, shared);
  }
  document.addEventListener("animin:motion-change", () => {
    if (panel && !document.contains(panel)) return;
    syncReducedState();
  });
  syncReducedState();
  // Debug blocks (#125): created for every tile, hidden while debug is
  // off; the toggle event re-renders them from the stored last runs.
  document.addEventListener("animin:debug-change", () => {
    if (panel && !document.contains(panel)) return;
    renderAllDebugBlocks(cards, shared);
  });
  renderAllDebugBlocks(cards, shared);
  syncPlayVisibility(root, shared);
  syncBarReadout(barReadout, shared);
}
