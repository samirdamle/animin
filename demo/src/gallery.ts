// Gallery runtime wiring (demo spec §3.2, §6.1; step D4; #91 single panel).
//
// The tiles are server-rendered by scripts/gallery.mjs from
// presets.json. One shared panel drives all 22 tiles: the panel is a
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
// writes the shared state first, then re-renders all 22 tiles (shown
// code; Direction also swaps the Directional fade tile's preset /
// sets the Wipe edge / Shake axis). At rest the shared state is empty: no
// push-button group shows a pressed button, and the sliders sit at
// their resting stops (#97: duration 500 ms, distance 25 px, gap
// 80 ms, delay 0 — the values a move writes, not values already
// applied to the tiles).
//
// Loop owns repetition (#91): in the gallery, no preset repeats on its
// own. The tile code never carries `iterations` (scripts/gallery.mjs
// strips it at render); a Loop-on run adds `iterations: "infinite"` at
// run time, a Loop-off run plays once. Turning Loop on starts all
// tiles looping at once (there is no Play while Loop is on, so the
// toggle is the only way to start them); turning it off cancels the
// running loops and the tiles return to rest.
//
// Auto-play (#100, reversing #91's "sliders never replay"): every panel
// change replays all 22 tiles. Sliders replay on release (the `change`
// event) — the shown code still updates live on `input` while dragging,
// but the motion waits for the thumb to lift, so a drag does not fire
// dozens of runs. Push buttons (easing, Mode, Direction) replay
// immediately on tap, as before. A replay cancels any in-flight run
// first; with Loop on, a change restarts the loops with the new values.
// Reduced motion is never overridden: while it is on, panel changes
// update the code but do not replay.
//
// At-rest identity (§6.1): with every control at its starting position
// the shown config is exactly `{ preset, ...defaults }` minus
// `iterations`. A control that returns to its starting value removes
// the key it added — `delay` is present only above 0, `mode` only when
// flipped from the tile's natural direction (rendered as
// `data-natural` on the tile). Direction is a defaults key on "key"
// tiles (Wipe, slide-out, page-turn, shake), so returning to the
// starting direction
// restores the default value instead of deleting the key.
//
// 22 tiles for 26 presets (#68, #110): the four fade directions share one
// Directional fade tile (Direction swaps the preset) and wipe-in/out
// share one Wipe tile (Direction sets the `direction` key). Page-turn
// (#110) is its own tile; Direction sets its hinge edge (left/right
// only, up/down ignored like slide-out). Shake (#115) follows all
// four directions: Up/Down shake vertically, Left/Right horizontally.

import { animin, type AnimationConfig } from "@samirdamle/animin";
// PRESETS is imported as a USED value, not a bare side-effect import:
// the package declares "sideEffects": false, so esbuild silently drops
// `import "@samirdamle/animin/presets"` and the bundle then throws
// "expected a known preset name" on the first preset call — caught by
// scripts/smoke-demo.mjs. Importing the catalogue array pulls all 26
// preset modules into the graph, and each self-registers on import.
import { PRESETS } from "@samirdamle/animin/presets";
import { isDebug, isReducedMotion, motionConfig } from "./chrome";

/** The gallery card count (demo spec §3.2, #68, #110): 26 presets − 3 folded
 *  fade directions − 1 folded wipe-out = 22 cards. test/demo.test.ts
 *  cross-checks this against `renderGallery`, so drift fails loudly
 *  instead of shipping a short gallery. */
export const GALLERY_CARD_COUNT = 22;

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

/** "500 ms" / "25 px" — the slider stop readout (mirrors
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
  | "direction";

/** Slider keys of the shared state. */
type SharedSliderKey = "duration" | "distance" | "gap" | "delay";

/** One shared control state for the gallery (#86, #91): the values
 *  every tile shows for the synced keys, plus the Loop switch. A key
 *  absent here is at rest — the tile shows its own default. The state
 *  holds VALUES, not per-tile defaults: once a value is set, every tile
 *  it applies to shows that value — duration is no longer clamped per
 *  tile (#94: the shared duration stop applies to every tile) —
 *  and there is no per-tile "back to my default" — reload
 *  restores the at-rest gallery. The only key-removing cases are the
 *  existing ones — delay 0 and mode-at-natural — now applied to all
 *  tiles. Created fresh per `wireGallery` call, so a re-render starts
 *  from at-rest. */
type GallerySharedState = {
  duration?: number;
  distance?: number;
  gap?: number;
  delay?: number;
  easing?: string;
  mode?: "in" | "out";
  direction?: "up" | "down" | "left" | "right";
  loop: boolean;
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
    if (natural !== "in" && natural !== "out") return;
    if (value === natural) delete shown.mode;
    else shown.mode = value;
    // Mode-flip duration (#119): with no panel duration set, the
    // standard enter/exit defaults swap with the effective mode
    // (600 ms in ↔ 400 ms out, library Rule M) so a flipped tile
    // runs at the flipped direction's default, not the natural
    // one's. A panel-set duration wins and is never swapped; a
    // preset's own non-standard default (draw-in's 1200 ms) is
    // left alone. Shown code == run, as everywhere here.
    if (shared.duration === undefined) {
      if (value === "out" && shown.duration === 600) shown.duration = 400;
      else if (value === "in" && shown.duration === 400)
        shown.duration = 600;
    }
    writeShownConfig(card, shown);
    return;
  }
  // direction — a missing key or an explicit null (slide-out's and
  // page-turn's up/down) means the direction is unsupported: the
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
  if (kind === "preset") {
    shown.preset = value;
    (card as HTMLElement).dataset.preset = value;
    const def = PRESETS.find((p) => p.name === value);
    const description = card.querySelector(".description");
    if (def?.description && description) {
      description.textContent = def.description;
    }
  } else {
    shown.direction = value;
  }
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
  const loop = panel.querySelector<HTMLButtonElement>("[data-panel-loop]");
  loop?.setAttribute("aria-pressed", String(shared.loop));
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

/** The bottom bar readout (§6.1, #91): the shared duration and easing
 *  once set, or "Defaults" while the shared state is empty — and
 *  "Looping" while Loop is on, when Play is hidden and the bar shows
 *  the looping state instead. */
function syncBarReadout(
  readout: Element | null,
  shared: GallerySharedState,
): void {
  if (!readout) return;
  if (shared.loop) {
    readout.textContent = "Looping";
    return;
  }
  const parts: string[] = [];
  if (shared.duration !== undefined) {
    parts.push(formatControlValue("duration", shared.duration));
  }
  if (shared.easing !== undefined) parts.push(labelCase(shared.easing));
  readout.textContent = parts.length > 0 ? parts.join(" · ") : "Defaults";
}

/** Run one tile's shown config on its sample. Repetition is panel
 *  state, never preset data (#91): Loop on adds `iterations:
 *  "infinite"` at run time; Loop off bounds the presets whose
 *  defaults repeat forever (float / spin / marquee / ken-burns) to a
 *  single iteration — the shown config never carries `iterations`,
 *  so a Loop-off run plays once. A finite preset count (pulse's 2)
 *  is the preset's shape, not repetition, and is left alone: the
 *  gallery shows each preset at its defaults (§3.2), and the panel's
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
      ?.iterations === "infinite";
  return {
    ...config,
    ...motionConfig(),
    ...(shared.loop
      ? { iterations: "infinite" as const }
      : repeatsForever
        ? { iterations: 1 as const }
        : {}),
  };
}

// --- Debug blocks (#125) -------------------------------------------------
// Below each tile's code snippet, the truth of the last run, read from
// the live Animation objects (effect.getTiming()/getKeyframes()) and
// the sample's inline style — never re-derived from the config, so a
// compiler or wiring defect shows up here instead of being papered
// over. The resolved config is the current one (it follows panel
// changes); the last run is labelled as such, so a panel change that
// has not replayed yet reads as a visible mismatch, not a lie.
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

export function renderDebugBlock(
  card: Element,
  shared: GallerySharedState,
): void {
  const block = ensureDebugBlock(card);
  if (!block) return;
  block.hidden = !isDebug();
  const run = debugRuns.get(card);
  const payload: Record<string, unknown> = {
    resolvedConfig: resolvedRunConfig(card, shared),
    lastRun: run
      ? {
          config: run.config,
          animations: run.animations.map((anim) => {
            const effect = anim.effect as KeyframeEffect | null;
            const target = effect?.target ?? null;
            return {
              target: describeTarget(target),
              timing: effect?.getTiming() ?? null,
              keyframes: effect?.getKeyframes() ?? null,
              inlineStyle:
                target instanceof HTMLElement || target instanceof SVGElement
                  ? target.style.cssText
                  : "",
            };
          }),
        }
      : "not run yet",
  };
  block.textContent =
    "Debug — applied styles/effects\n" +
    JSON.stringify(
      payload,
      (_key, value: unknown) =>
        value === Number.POSITIVE_INFINITY ? "Infinity" : value,
      2,
    );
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
  // per wiring — a re-render starts from at-rest, with every tile
  // showing its own defaults.
  const shared: GallerySharedState = { loop: false };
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
      if (dir !== "in" && dir !== "out") continue;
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
      if (
        dir !== "up" &&
        dir !== "down" &&
        dir !== "left" &&
        dir !== "right"
      ) {
        continue;
      }
      button.addEventListener("click", () => {
        shared.direction = dir as "up" | "down" | "left" | "right";
        syncSharedKey(cards, shared, "direction");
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
