// Gallery generation (demo spec §3.2, §6.1, §7.2; step D3).
//
// Pure renderer: `renderGallery(presets)` turns the presets.json records
// into the gallery markup the build script injects at {{GALLERY}}.
// 21 cards for 25 records (#68): the four fade directions share one
// Directional fade card and wipe-in/out share one Wipe card, so the rendered card
// count is the grouped count (`cardRecords(presets).length`), asserted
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
//   - the shown config: `{ preset, ...defaults }` from the record —
//     exactly what Play runs, so the card never lies about its config;
//   - a Play button, and — enter/exit presets only — a mode toggle
//     (Enter / Exit) that flips `mode` and replays (gallery.ts owns
//     the behaviour);
//   - a Direction group (Up / Down / Left / Right) where the preset
//     has a direction: it swaps the preset on the Fade card, sets the
//     `direction` key on Wipe and slide-out, and is disabled everywhere
//     else — a control that cannot change what the card does renders
//     disabled, never omitted.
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

/** "fade-up" -> "Fade up". */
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

/** A record's defaults with the demo overrides applied (same merge
 *  as `cardConfig`, for the controls that read defaults directly). */
export function effectiveDefaults(record) {
  return { ...(record.defaults ?? {}), ...(CARD_OVERRIDES[record.name] ?? {}) };
}

/** The config a card shows and runs: `{ preset, ...defaults }`. */
export function cardConfig(record) {
  return { preset: record.name, ...effectiveDefaults(record) };
}

/**
 * Easing push buttons, in display order (demo spec §6.1): smooth first
 * (the signature default), then the rest. This is the library's locked
 * set (library §7) — there is no `spring` easing, so there is no spring
 * button. test/demo.test.ts cross-checks this list against the
 * library's EASING_VALUES keys, so drift fails loudly.
 */
export const EASING_BUTTONS = [
  "smooth",
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "overshoot",
];

/** "ease-in-out" -> "Ease-in-out" (first letter only). */
export function labelCase(name) {
  return String(name).charAt(0).toUpperCase() + String(name).slice(1);
}

/** True when the preset's effects reference the `distance` variable
 *  (translate presets) — the distance slider applies only then. */
export function usesDistance(record) {
  return JSON.stringify(record.effects ?? []).includes("distance");
}

/** Duration slider max (demo spec §6.1): 2000 ms floor, so duration
 *  1500 is settable on a 600 ms preset; never below the card's
 *  starting duration — which is the effective default (§3.2, #73),
 *  so the ken-burns slider tops out at 5000, not the preset's 12000. */
export function durationMax(record) {
  const d = effectiveDefaults(record).duration;
  if (typeof d !== "number" || !Number.isFinite(d) || d <= 0) {
    throw new Error(
      `renderGallery: preset ${record.name} is missing a numeric duration default`,
    );
  }
  return Math.max(2000, d);
}

/** True when `mode` has an effect on this preset: direction-neutral
 *  presets (natural null) ignore `mode` at compile time (library §8.5),
 *  so their mode group is rendered disabled, never live. */
export function modeApplies(record) {
  return record.natural === "in" || record.natural === "out";
}

/** Direction buttons, in display order (demo spec §6.1, #68). */
export const DIRECTIONS = ["up", "down", "left", "right"];

/** "up" -> "Up" (first letter only, like `labelCase`). */
export function directionLabel(dir) {
  return String(dir).charAt(0).toUpperCase() + String(dir).slice(1);
}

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
export const DIRECTION_GROUPS = [
  {
    card: "fade",
    // "Directional fade", not "Fade": the plain `fade` preset (opacity
    // only) is its own card titled "Fade", so two cards titled "Fade"
    // would be indistinguishable in the grid.
    title: "Directional fade",
    base: "fade-up",
    members: ["fade-up", "fade-down", "fade-left", "fade-right"],
    kind: "preset",
    map: { up: "fade-up", down: "fade-down", left: "fade-left", right: "fade-right" },
    initial: "up",
  },
  {
    card: "wipe",
    title: "Wipe",
    base: "wipe-in",
    members: ["wipe-in", "wipe-out"],
    kind: "key",
    map: { up: "top", down: "bottom", left: "left", right: "right" },
    initial: "down",
  },
];

/**
 * Single presets with a live Direction group but no grouping (#68):
 * slide-out's registry edge map is left/right only (library §8.2,
 * `EDGES2` — there is no up/down travel), so Up/Down render disabled.
 */
export const DIRECTION_KEYS = {
  "slide-out": {
    kind: "key",
    map: { up: null, down: null, left: "left", right: "right" },
    initial: "left",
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
  }
  return cards;
}

/**
 * Where a preset is shown in the gallery, for the docs generator
 * (`scripts/presets.mjs`) and tests: `{ card, via }` when the preset
 * is folded into a group card — `card` is the card's `data-preset`,
 * `via` names the control that selects it — or `null` when the preset
 * is its own card. wipe-out is reached by Mode, not Direction: the
 * Wipe card's base is wipe-in at the default (bottom) edge, so Mode
 * Exit on it is wipe-out at its defaults.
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

/** "600 ms" / "24 px" — the slider value readout. */
export function formatControlValue(key, value) {
  return key === "distance" ? `${value} px` : `${value} ms`;
}

/** One slider row. `disabled` sliders render with a "—" readout: the
 *  parameter does not apply to this preset, and the readout says so
 *  instead of showing a number that would do nothing. */
export function renderSlider(record, key, { min, max, step, value, disabled, label }) {
  const id = `${key}-${record.name}`;
  const readout = disabled ? "—" : formatControlValue(key, value);
  return (
    `<div class="control-row">` +
    `<label for="${id}">${escapeHtml(label)}</label>` +
    `<input type="range" id="${id}" data-control="${key}" min="${min}" max="${max}" step="${step}" value="${value}"${disabled ? " disabled" : ""} aria-label="${escapeHtml(label)}">` +
    `<output for="${id}" data-value="${key}">${escapeHtml(readout)}</output>` +
    `</div>`
  );
}

/** The per-card control panel (demo spec §6.1): four sliders + easing,
 *  mode and direction push-button groups. Rendered from the same record
 *  as the card, so the controls exist from first paint, like Play. */
export function renderControls(record) {
  const defaults = effectiveDefaults(record);
  const easing = defaults.easing ?? "smooth";
  const easingButtons = EASING_BUTTONS.map(
    (name) =>
      `<button type="button" data-gallery-easing="${name}" aria-pressed="${name === easing ? "true" : "false"}">${escapeHtml(labelCase(name))}</button>`,
  ).join("");
  const natural = record.natural;
  const modeDisabled = !modeApplies(record);
  // Mode buttons are labelled Enter / Exit (#68) — the config field
  // they flip stays `mode: "in" | "out"` (library Rule M); the
  // `data-gallery-mode` value is the config value, the label is the
  // human word. The group used to be labelled "Direction" — that name
  // now belongs to the Direction group below.
  const modeButton = (dir) =>
    `<button type="button" data-gallery-mode="${dir}" aria-pressed="${natural === dir ? "true" : "false"}"${modeDisabled ? " disabled" : ""}>${dir === "in" ? "Enter" : "Exit"}</button>`;
  // Direction buttons (#68): the button carries its own effect in
  // `data-direction-value` — the preset name on a "preset" card
  // (Fade), the edge on a "key" card (Wipe, slide-out) — so the
  // runtime needs no copy of the map. A `null` map value (slide-out
  // Up/Down) and every button on a card without a direction control
  // render disabled with no value: a live button that could not change
  // what the card does would lie.
  const direction = record.direction;
  const directionButton = (dir) => {
    const value = direction?.map[dir] ?? null;
    const pressed = direction?.initial === dir;
    const disabled = value === null;
    return (
      `<button type="button" data-gallery-direction="${dir}"` +
      (value === null ? "" : ` data-direction-value="${escapeHtml(value)}"`) +
      ` aria-pressed="${pressed ? "true" : "false"}"${disabled ? " disabled" : ""}>${escapeHtml(directionLabel(dir))}</button>`
    );
  };
  return (
    `<div class="card-controls">` +
    renderSlider(record, "duration", {
      min: 100,
      max: durationMax(record),
      step: 50,
      value: defaults.duration,
      disabled: false,
      label: "Duration",
    }) +
    renderSlider(record, "distance", {
      min: 0,
      max: 96,
      step: 4,
      value: defaults.distance ?? 24,
      disabled: !usesDistance(record),
      label: "Distance",
    }) +
    renderSlider(record, "gap", {
      min: 0,
      max: 400,
      step: 10,
      value: defaults.gap ?? 80,
      disabled: defaults.gap === undefined,
      label: "Stagger gap",
    }) +
    renderSlider(record, "delay", {
      min: 0,
      max: 2000,
      step: 50,
      value: 0,
      disabled: false,
      label: "Delay",
    }) +
    `<div class="control-row control-buttons" role="group" aria-label="Easing">` +
    `<span class="control-label">Easing</span>${easingButtons}</div>` +
    `<div class="control-row control-buttons" role="group" aria-label="Mode">` +
    `<span class="control-label">Mode</span>${modeButton("in")}${modeButton("out")}</div>` +
    `<div class="control-row control-buttons" role="group" aria-label="Direction">` +
    `<span class="control-label">Direction</span>${DIRECTIONS.map(directionButton).join("")}</div>` +
    `</div>`
  );
}

/** One gallery card. `record` is a card record from `cardRecords` —
 *  a presets.json record plus `cardTitle` and, where it applies,
 *  `direction`. Group cards render from their base record: the Fade
 *  card's shown config is fade-up's, the Wipe card's wipe-in's.
 *  `data-direction-kind` tells the runtime how a Direction tap changes
 *  the shown config ("preset" = swap the preset name, "key" = set the
 *  `direction` key); cards without a direction control carry no kind
 *  and their Direction buttons are all disabled. */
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
  const configId = `card-config-${record.name}`;
  const title = record.cardTitle ?? titleCase(record.name);
  const kind = record.direction?.kind;
  return (
    `<article class="gallery-card" data-preset="${escapeHtml(record.name)}" data-natural="${escapeHtml(record.natural ?? "none")}"${kind ? ` data-direction-kind="${escapeHtml(kind)}"` : ""}>` +
    `<div class="sample">${sampleHtml(record.name)}</div>` +
    `<h3>${escapeHtml(title)}</h3>` +
    `<p class="family">${escapeHtml(titleCase(record.family))}</p>` +
    `<p class="description">${escapeHtml(record.description)}</p>` +
    renderControls(record) +
    `<pre class="card-config" id="${configId}">${escapeHtml(JSON.stringify(config))}</pre>` +
    `<p class="card-actions">` +
    `<button type="button" data-gallery-play>Play</button>` +
    `<button type="button" data-copy-from="#${configId}">Copy</button>` +
    `</p>` +
    `</article>`
  );
}

/**
 * Render the whole gallery from the presets.json records — 21 cards
 * for 25 records (#68, see `cardRecords`). Throws on a missing, empty,
 * or malformed list — never an empty grid.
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
  return `<div class="gallery-grid" id="gallery-grid">\n${cards}\n</div>`;
}
