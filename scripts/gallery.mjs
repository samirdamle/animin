// Gallery generation (demo spec §3.2, §6.1, §7.2; step D3).
//
// Pure renderer: `renderGallery(presets)` turns the presets.json records
// into the gallery markup the build script injects at {{GALLERY}}.
// 18 cards for 17 records (#150): plain Fade and Directional fade are
// separate tiles over the one `fade` preset, so the rendered card
// count is `cardRecords(presets).length`, asserted
// by the build script and by test/demo.test.ts.
//
// Fail-loud (§7.2): a missing or empty presets list throws instead of
// rendering an empty gallery — the build must not ship a gallery that
// silently lost presets. A direction group whose member preset is
// missing throws the same way: a preset that cannot be reached from
// any card is a bug, not a quieter gallery.
//
// Each card carries:
//   - a sample element, deliberately boring (a plain square) except
//     marquee (duplicated text strip), draw-in (an SVG path) and
//     assemble (a container of three small squares);
//   - the shown config: `{ preset, ...defaults }` minus `iterations`
//     (Loop owns repetition, #91), with the panel defaults applied
//     (#134: duration 4000 ms on every tile, distance 100 px and
//     stagger gap 320 ms where they apply) — exactly what a Loop-off
//     run plays, so the card never lies about its config;
//   - the config collapsed by default (#99): a one-line preview (the
//     compact JSON, ellipsis-truncated by CSS) with the full `<pre>`
//     hidden behind a per-tile Show/Hide code toggle;
//   - a Copy button for that config, visible in both states.
// No controls live on the cards (#91): every control is in the single
// panel rendered once by `renderPanel()` — sliders, easing / mode /
// direction push buttons, Loop, Play. A Direction group still exists
// per card only as DATA (`data-direction-kind` + `data-direction-map`):
// the panel's Direction buttons read the map to decide what a tap
// does to that card — swap the preset on the Fade card, set the
// `direction` key on Directional fade, Wipe, page-turn, and shake (#115),
// nothing elsewhere. Tiles also
// carry `data-uses-distance` and `data-has-gap` so the runtime can
// apply the shared state without a copy of the records. Duration has
// no per-tile clamp (#94): the shared duration stop applies to every
// tile, so no `data-duration-max` is rendered. Each panel slider is
// a six-stop index range (#97); its stop ladder is rendered once as
// `data-panel-stops` for the runtime and as tick labels for the eye.
//
// The module is also imported by test/demo.test.ts, so it must stay
// side-effect free and Node-importable (no DOM access at import time).

/** Escape text for HTML content and attribute values. */
export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** "gradient-fade" -> "Gradient fade". */
export function titleCase(name) {
  const words = String(name).split("-");
  return words
    .map((word, i) =>
      i === 0
        ? word.charAt(0).toUpperCase() + word.slice(1)
        : word,
    )
    .join(" ");
}

/** The sample element for one preset (demo spec §6.1). */
export function sampleHtml(name) {
  if (name === "draw-in") {
    return (
      '<svg class="sample-svg" viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M8,32 H56" /></svg>'
    );
  }
  if (name === "assemble") {
    return (
      '<div class="assemble-sample"><span></span><span></span><span></span></div>'
    );
  }
  if (name === "marquee") {
    return (
      '<div class="sample-marquee">Animin · Animin · Animin · Animin ·</div>'
    );
  }
  return '<div class="sample-square"></div>';
}

/** The config a card shows and runs: `{ preset, ...defaults }`, with
 *  demo-side overrides applied last (demo spec §3.2, #73). The
 *  overrides live here, in the gallery — never in `presets.json`:
 *  the library's ken-burns default stays the slow 12 s / 1.15 drift,
 *  the demo card starts faster and deeper so the zoom reads. */
export const CARD_OVERRIDES = {
  "ken-burns": { duration: 5000, scale: 1.3 },
};

/** Panel defaults applied on load (#134): duration, distance, and
 *  stagger gap start set — in the shared state, the slider
 *  positions, the readouts, and every shown config they govern.
 *  Delay, easing, Mode, Direction, and Loop start unset/off. */
export const PANEL_DEFAULTS = {
  duration: 4000,
  distance: 100,
  gap: 320,
};

/** A record's defaults with the demo overrides applied (same merge
 *  as `cardConfig`, for the controls that read defaults directly). */
export function effectiveDefaults(record) {
  return { ...(record.defaults ?? {}), ...(CARD_OVERRIDES[record.name] ?? {}) };
}

/** The config a card shows and runs: `{ preset, ...defaults }` — except
 *  `iterations`, which the gallery never shows or runs from preset data
 *  (Loop owns repetition, demo spec §6.1, #91): a tile run with Loop
 *  off plays once, and with Loop on the panel adds
 *  `repeat: "forever"` at run time. The preset data is untouched
 *  — float / spin / marquee / ken-burns (and pulse) still carry
 *  `repeat: "forever"` in presets.json; the gallery just does not
 *  surface it, so the shown config is exactly what a Loop-off run does. */
export function cardConfig(record) {
  const shown = { preset: record.name, ...effectiveDefaults(record) };
  delete shown.repeat;
  delete shown.swing;
  // Panel defaults are applied on load (#134), not merely resting
  // slider positions: the shown config carries them wherever the
  // control applies, exactly as a slider move would write them.
  Object.assign(shown, record.configExtra ?? {});
  shown.duration = PANEL_DEFAULTS.duration;
  if (usesDistance(record)) shown.distance = PANEL_DEFAULTS.distance;
  if (record.defaults.gap !== undefined) shown.gap = PANEL_DEFAULTS.gap;
  return shown;
}

/**
 * Easing push buttons, in display order (demo spec §6.1, #98): the
 * two-row segmented block reads Linear / Ease / Ease-in / Ease-out,
 * then Ease-in-out / Smooth / Overshoot. This is the library's locked
 * set (library §7) — there is no `spring` easing, so there is no spring
 * button. test/demo.test.ts cross-checks this list against the
 * library's EASING_VALUES keys, so drift fails loudly.
 */
export const EASING_BUTTONS = [
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "smooth",
  "overshoot",
];

/** "ease-in-out" -> "Ease-in-out" (first letter only). */
export function labelCase(name) {
  return String(name).charAt(0).toUpperCase() + String(name).slice(1);
}

/** True when the preset takes a `distance` param (#121) — its effects
 *  reference the variable, or its defaults carry it (shake's amplitude
 *  and assemble's child distance resolve outside the effects data).
 *  The distance slider applies only then. */
export function usesDistance(record) {
  return (
    record.defaults?.distance !== undefined ||
    JSON.stringify(record.effects ?? []).includes("distance")
  );
}

/** Direction buttons, in display order (demo spec §6.1, #68). */
export const DIRECTIONS = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];

/** "up" -> "Up" (first letter only, like `labelCase`). */
export function directionLabel(dir) {
  return String(dir).toUpperCase();
}
const E8_MAP = { tl: "tl", tc: "tc", tr: "tr", ml: "ml", mc: null, mr: "mr", bl: "bl", bc: "bc", br: "br" };
const E2_MAP = { tl: null, tc: null, tr: null, ml: "left", mc: null, mr: "right", bl: null, bc: null, br: null };

/**
 * Direction groups (#68, demo spec §3.2): preset records that collapse
 * into one gallery card. `card` is the group slug ("fade", "wipe");
 * `title` is the card's `<h3>` text — the Fade group is titled
 * "Directional fade" (see below), the Wipe group "Wipe";
 * `base` is the preset record the card renders from at rest; `members`
 * are all the presets the card covers; `kind` says how a Direction tap
 * changes the shown config — "preset" swaps the preset name (fade),
 * "key" sets the `direction` key (wipe — the registry resolves the key
 * to the clip-path inset, library §8.1); `map` is direction → preset
 * name or edge (`null` = that button is disabled); `initial` is the
 * direction pressed at rest (the card's at-rest config).
 */
export const DIRECTION_GROUPS = [];

/** Directional fade tile (#150): a second card over `fade` with a
 *  travel direction; plain Fade stays its own tile. */
export const DIRECTIONAL_FADE = {
  cardTitle: "Directional fade",
  cardId: "directional-fade",
  configExtra: { direction: "top" },
  defaults: { duration: 600, easing: "smooth", direction: "top", distance: 24 },
  direction: {
    kind: "key",
    map: E8_MAP,
    initial: "tc",
  },
};

/**
 * Single presets with a live Direction group but no grouping (#68):
 * Page-turn (#110) is left/right hinge only, so Up/Down are ignored.
 * Shake (#115) takes all four: Up/Down shake vertically
 * (`top` / `bottom`), Left/Right horizontally. Bounce (#116)
 * takes all four (bounce toward the edge). Spin (#116) is
 * Left/Right only: Right is clockwise, Left anticlockwise;
 * Up/Down are ignored.
 */
export const DIRECTION_KEYS = {
  // Gradient-fade (#146): Direction names travel; panel Down is
  // `bottom` (front top → bottom), the preset default.
  "gradient-fade": {
    kind: "key",
    map: E8_MAP,
    initial: "bc",
  },
  wipe: {
    kind: "key",
    map: E8_MAP,
    initial: "bc",
  },
  "page-turn": {
    kind: "key",
    map: E2_MAP,
    initial: "ml",
  },
  shake: {
    kind: "key",
    map: E8_MAP,
    initial: "ml",
  },
  bounce: {
    kind: "key",
    map: E8_MAP,
    initial: "tc",
  },
  float: {
    kind: "key",
    map: E8_MAP,
    initial: "tc",
  },
  spin: {
    kind: "key",
    map: E2_MAP,
    initial: "mr",
  },
};

/**
 * The direction control for one card record, or `undefined` when the
 * card has none: `{ kind, map, initial }` from the group table above.
 * Group bases carry their group's control; folded members never reach
 * here (they are not cards); every other record checks DIRECTION_KEYS.
 */
export function directionControl(record) {
  const group = DIRECTION_GROUPS.find((g) => g.base === record.name);
  if (group) {
    return { kind: group.kind, map: group.map, initial: group.initial };
  }
  const keys = DIRECTION_KEYS[record.name];
  if (keys) {
    return { kind: keys.kind, map: keys.map, initial: keys.initial };
  }
  return undefined;
}

/**
 * The card records to render, in presets.json order (#68): a group
 * base renders its group card in place; folded members (every member
 * except the base) render nothing — they are reached from the group
 * card's Direction / Mode controls. Throws when a group's member
 * preset is missing: a preset unreachable from any card is a bug.
 * A card record is the preset record plus `cardTitle` (the `<h3>`
 * text) and, where it applies, `direction` (see `directionControl`).
 */
export function cardRecords(presets) {
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new Error(
      "renderGallery: presets.json has no presets — refusing to render an empty gallery",
    );
  }
  const byName = new Map(presets.map((p) => [p.name, p]));
  for (const group of DIRECTION_GROUPS) {
    for (const member of group.members) {
      if (!byName.has(member)) {
        throw new Error(
          `renderGallery: direction group "${group.card}" is missing preset ${member} — refusing to render a gallery that silently lost a preset`,
        );
      }
    }
  }
  const folded = new Set(
    DIRECTION_GROUPS.flatMap((g) =>
      g.members.filter((m) => m !== g.base),
    ),
  );
  const groupByBase = new Map(DIRECTION_GROUPS.map((g) => [g.base, g]));
  const cards = [];
  for (const record of presets) {
    if (folded.has(record.name)) continue;
    const group = groupByBase.get(record.name);
    const direction = directionControl(record);
    cards.push({
      ...record,
      cardTitle: group?.title ?? titleCase(record.name),
      ...(direction ? { direction } : {}),
    });
    if (record.name === "fade") {
      cards.push({ ...record, ...DIRECTIONAL_FADE });
    }
  }
  return cards;
}

/**
 * Where a preset is shown in the gallery: every preset is its own
 * card since #150 (Directional fade is an extra tile over `fade`),
 * so this always returns null; kept for the docs generator.
 */
export function groupCardFor(name) {
  for (const group of DIRECTION_GROUPS) {
    if (!group.members.includes(name) || name === group.base) continue;
    if (group.card === "wipe") {
      return { card: group.base, via: "Mode: Exit" };
    }
    const dir = DIRECTIONS.find((d) => group.map[d] === name);
    return {
      card: group.base,
      via: dir ? `Direction: ${directionLabel(dir)}` : null,
    };
  }
  return null;
}

/** "4000 ms" / "100 px" — the slider stop readout. Duration, gap, and
 *  delay always read in milliseconds (#97), never seconds. */
export function formatControlValue(key, value) {
  return key === "distance" ? `${value} px` : `${value} ms`;
}

/** The six stops for each panel slider (demo spec §6.1, #97). The
 *  range input's value is the stop index (0–5); the shared state,
 *  readout, and shown code carry the stop's ms/px value. */
export const PANEL_SLIDER_STOPS = {
  duration: [250, 500, 1000, 2000, 4000, 8000],
  distance: [10, 25, 50, 75, 100, 200],
  gap: [0, 40, 80, 160, 320, 400],
  delay: [0, 125, 250, 500, 1000, 2000],
};

/** Where each slider starts (#97, #134): the index of its applied
 *  default stop — duration 4000 ms, distance 100 px, gap 320 ms —
 *  and delay at 0, unset. */
export const PANEL_SLIDER_DEFAULT_INDEX = {
  duration: 4,
  distance: 4,
  gap: 4,
  delay: 0,
};

/** One panel slider: an index range (min 0, max 5, step 1) so the
 *  thumb snaps to a stop by construction, including keyboard arrows
 *  (one stop per press). The ladder rides on `data-panel-stops` for
 *  the runtime — one source, no second copy — and shows as tick
 *  labels under the slider. `aria-valuetext` carries the formatted
 *  stop, since the index alone says nothing. The panel is rendered
 *  once, so ids are `panel-<key>` — never per-card. */
export function renderPanelSlider(key, { label }) {
  const id = `panel-${key}`;
  const stops = PANEL_SLIDER_STOPS[key];
  const defaultIndex = PANEL_SLIDER_DEFAULT_INDEX[key];
  const defaultValue = stops[defaultIndex];
  const ticks = stops.map((stop) => `<span>${stop}</span>`).join("");
  return (
    `<div class="control-slider">` +
    `<div class="control-row">` +
    `<label for="${id}">${escapeHtml(label)}</label>` +
    `<input type="range" id="${id}" data-panel-control="${key}" data-panel-stops="${stops.join(",")}" min="0" max="5" step="1" value="${defaultIndex}" aria-label="${escapeHtml(label)}" aria-valuetext="${escapeHtml(formatControlValue(key, defaultValue))}">` +
    `<output for="${id}" data-panel-value="${key}">${escapeHtml(formatControlValue(key, defaultValue))}</output>` +
    `</div>` +
    `<div class="control-ticks" aria-hidden="true">${ticks}</div>` +
    `</div>`
  );
}

/** The single shared control panel (demo spec §3.2, §6.1, #91): the
 *  §6.1 inventory from #60, moved unchanged from the per-card panels
 *  into one panel rendered once. The panel defaults are applied on
 *  load (#134): the sliders start at duration 4000 ms, distance
 *  100 px, gap 320 ms (delay 0, unset), and the shown configs carry
 *  those values where they apply; no push-button group shows a
 *  pressed button. Play is visible only while Loop is off (the
 *  runtime hides it); Loop and Play disable while reduced motion is in
 *  force (§6.5). */
export function renderPanel() {
  const easingButton = (name) =>
    `<button type="button" data-panel-easing="${name}" aria-pressed="false">${escapeHtml(labelCase(name))}</button>`;
  // Segmented groups (#98, demo spec §6.1): Direction and Mode are
  // single rows; Easing is a two-row block (first four, then three).
  // Presentation only — the buttons, data attributes, and wiring are
  // unchanged; Loop and Play stay standalone.
  const easingRows =
    `<span class="segmented-row">${EASING_BUTTONS.slice(0, 4).map(easingButton).join("")}</span>` +
    `<span class="segmented-row">${EASING_BUTTONS.slice(4).map(easingButton).join("")}</span>`;
  const modeButton = (dir) =>
    `<button type="button" data-panel-mode="${dir}" aria-pressed="false">${dir === "enter" ? "Enter" : "Exit"}</button>`;
  const directionButton = (dir) =>
    `<button type="button" data-panel-direction="${dir}" aria-pressed="false"${dir === "mc" ? " disabled" : ""}>${escapeHtml(directionLabel(dir))}</button>`;
  const originButton = (dir) =>
    `<button type="button" data-panel-origin="${dir}" aria-pressed="false">${escapeHtml(directionLabel(dir))}</button>`;
  const nineGrid = (btn) =>
    [0, 3, 6].map((i) => `<span class="segmented-row">${DIRECTIONS.slice(i, i + 3).map(btn).join("")}</span>`).join("");
  return (
    `<div class="gallery-panel" data-gallery-panel>` +
    `<h3>Controls</h3>` +
    renderPanelSlider("duration", { label: "Duration" }) +
    renderPanelSlider("distance", { label: "Distance" }) +
    renderPanelSlider("gap", { label: "Stagger gap" }) +
    renderPanelSlider("delay", { label: "Delay" }) +
    `<div class="control-row control-buttons segmented-group" role="group" aria-label="Easing">` +
    `<span class="control-label">Easing</span><span class="segmented segmented-easing">${easingRows}</span></div>` +
    `<div class="control-row control-buttons segmented-group" role="group" aria-label="Mode">` +
    `<span class="control-label">Mode</span><span class="segmented">${modeButton("enter")}${modeButton("exit")}</span></div>` +
    `<div class="control-row control-buttons segmented-group" role="group" aria-label="Direction">` +
    `<span class="control-label">Direction</span><span class="segmented segmented-easing">${nineGrid(directionButton)}</span></div>` +
    `<div class="control-row control-buttons segmented-group" role="group" aria-label="Origin">` +
    `<span class="control-label">Origin</span><span class="segmented segmented-easing">${nineGrid(originButton)}</span></div>` +
    `<div class="control-row control-buttons" role="group" aria-label="Loop">` +
    `<span class="control-label">Loop</span><button type="button" data-panel-loop aria-pressed="false">Loop</button>` +
    `<button type="button" data-panel-swing aria-pressed="false">Swing</button></div>` +
    `<div class="control-row control-buttons segmented-group" role="group" aria-label="Repeat">` +
    `<span class="control-label">Repeat</span><span class="segmented">` +
    [1, 2, 4].map((n) => `<button type="button" data-panel-repeat="${n}" aria-pressed="false">${n}</button>`).join("") +
    `</span></div>` +
    `<div class="control-row"><button type="button" class="panel-play" data-panel-play>Play</button></div>` +
    `</div>`
  );
}

/** One gallery card. `record` is a card record from `cardRecords` —
 *  a presets.json record plus `cardTitle` and, where it applies,
 *  `direction`. The Directional fade card renders from the fade record with a
 *  direction in its shown config.
 *  `data-direction-kind` tells the runtime how a panel Direction tap
 *  changes the shown config ("key" = set the `direction` key) and `data-direction-map` carries the
 *  direction → value map as JSON (a direction missing from the map is
 *  ignored for that card — page-turn's map has no up/down).
 *  `data-uses-distance` / `data-has-gap` say whether the shared
 *  distance / gap keys apply to the card. Duration has no per-tile
 *  clamp (#94) — the shared slider range applies to every tile, so
 *  no `data-duration-max` is rendered. Clicking
 *  the card (not its code or Copy button) replays just that card —
 *  gallery.ts owns the behaviour. */
export function renderCard(record) {
  if (!record || typeof record.name !== "string" || !record.name) {
    throw new Error("renderGallery: preset record is missing a name");
  }
  if (typeof record.family !== "string" || !record.family) {
    throw new Error(`renderGallery: preset ${record.name} is missing a family`);
  }
  if (typeof record.description !== "string" || !record.description) {
    throw new Error(
      `renderGallery: preset ${record.name} is missing a description`,
    );
  }
  if (
    record.defaults === undefined ||
    record.defaults === null ||
    typeof record.defaults !== "object"
  ) {
    throw new Error(
      `renderGallery: preset ${record.name} is missing a defaults object`,
    );
  }
  const config = cardConfig(record);
  const configId = `card-config-${record.cardId ?? record.name}`;
  const title = record.cardTitle ?? titleCase(record.name);
  const kind = record.direction?.kind;
  const directionMap = record.direction
    ? ` data-direction-map="${escapeHtml(JSON.stringify(record.direction.map))}"`
    : "";
  return (
    `<article class="gallery-card" data-preset="${escapeHtml(record.name)}"${record.cardId ? ` data-card="${escapeHtml(record.cardId)}"` : ""} data-natural="${escapeHtml(record.natural ?? "none")}"${kind ? ` data-direction-kind="${escapeHtml(kind)}"` : ""}${directionMap}${usesDistance(record) ? ` data-uses-distance="true"` : ""}${record.defaults.gap !== undefined ? ` data-has-gap="true"` : ""}>` +
    `<div class="sample">${sampleHtml(record.name)}</div>` +
    `<h3>${escapeHtml(title)}</h3>` +
    `<p class="family">${escapeHtml(titleCase(record.family))}</p>` +
    `<p class="description">${escapeHtml(record.description)}</p>` +
    `<p class="card-config-preview" aria-hidden="true">${escapeHtml(JSON.stringify(config))}</p>` +
    `<pre class="card-config" id="${configId}" hidden>${escapeHtml(JSON.stringify(config))}</pre>` +
    `<p class="card-actions">` +
    `<button type="button" data-code-toggle aria-expanded="false" aria-controls="${configId}">Show code</button>` +
    `<button type="button" data-copy-from="#${configId}">Copy</button>` +
    `<button type="button" data-copy-id>Copy ID</button>` +
    `</p>` +
    `</article>`
  );
}

/**
 * Render the whole gallery from the presets.json records — 18 cards
 * for 17 records (#150, see `cardRecords`). Throws on a missing, empty,
 * or malformed list — never an empty grid. Returns the gallery layout
 * (panel slot + tiles grid) plus the mobile chrome (#91): the bottom
 * sheet (which holds the panel below 1100 px — the runtime moves the
 * single panel node into it) and the fixed bottom bar (Controls +
 * Play + readout). The panel itself is rendered once, in the sidebar
 * slot — its desktop home; the runtime reparents it on the breakpoint.
 */
export function renderGallery(presets) {
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new Error(
      "renderGallery: presets.json has no presets — refusing to render an empty gallery",
    );
  }
  const cards = cardRecords(presets)
    .map((record) => renderCard(record))
    .join("\n");
  return (
    `<div class="gallery-layout">\n` +
    `<div class="gallery-panel-slot">${renderPanel()}</div>\n` +
    `<div class="gallery-grid" id="gallery-grid">\n${cards}\n</div>\n` +
    `</div>\n` +
    `<div class="gallery-scrim" data-gallery-scrim hidden></div>\n` +
    `<div class="gallery-sheet" id="gallery-sheet" data-gallery-sheet role="dialog" aria-modal="true" aria-label="Gallery controls" hidden>\n` +
    `<div class="sheet-head"><span class="sheet-grabber" data-sheet-grabber></span><button type="button" data-sheet-close>Close</button></div>\n` +
    `<div class="gallery-sheet-slot"></div>\n` +
    `</div>\n` +
    `<div class="gallery-bar" data-gallery-bar>\n` +
    `<button type="button" data-bar-controls aria-expanded="false" aria-controls="gallery-sheet">Controls</button>\n` +
    `<span class="bar-readout" data-bar-readout>4000 ms</span>\n` +
    `<button type="button" class="panel-play" data-panel-play>Play</button>\n` +
    `</div>`
  );
}
