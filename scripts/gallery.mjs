// Gallery generation (demo spec §3.2, §6.1, §7.2; step D3).
//
// Pure renderer: `renderGallery(presets)` turns the presets.json records
// into the gallery markup the build script injects at {{GALLERY}}.
// One card per record, always — the rendered card count must equal the
// record count, asserted by the build script and by test/demo.test.ts.
//
// Fail-loud (§7.2): a missing or empty presets list throws instead of
// rendering an empty gallery — the build must not ship a gallery that
// silently lost presets.
//
// Each card carries:
//   - a sample element, deliberately boring (a plain square) except
//     marquee (duplicated text strip), draw-in (an SVG path) and
//     assemble (a container of three small squares);
//   - the shown config: `{ preset, ...defaults }` from the record —
//     exactly what Play runs, so the card never lies about its config;
//   - a Play button, and — enter/exit presets only — an in/out toggle
//     that flips `mode` and replays (gallery.ts owns the behaviour).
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

/** The config a card shows and runs: `{ preset, ...defaults }`. */
export function cardConfig(record) {
  return { preset: record.name, ...(record.defaults ?? {}) };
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
 *  1500 is settable on a 600 ms preset; never below the default. */
export function durationMax(record) {
  const d = record.defaults?.duration;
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

/** The per-card control panel (demo spec §6.1): four sliders + easing
 *  and mode push-button groups. Rendered from the same record as the
 *  card, so the controls exist from first paint, like Play. */
export function renderControls(record) {
  const defaults = record.defaults ?? {};
  const easing = defaults.easing ?? "smooth";
  const easingButtons = EASING_BUTTONS.map(
    (name) =>
      `<button type="button" data-gallery-easing="${name}" aria-pressed="${name === easing ? "true" : "false"}">${escapeHtml(labelCase(name))}</button>`,
  ).join("");
  const natural = record.natural;
  const modeDisabled = !modeApplies(record);
  const modeButton = (dir) =>
    `<button type="button" data-gallery-mode="${dir}" aria-pressed="${natural === dir ? "true" : "false"}"${modeDisabled ? " disabled" : ""}>${dir === "in" ? "In" : "Out"}</button>`;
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
    `<div class="control-row control-buttons" role="group" aria-label="Direction">` +
    `<span class="control-label">Direction</span>${modeButton("in")}${modeButton("out")}</div>` +
    `</div>`
  );
}

/** One gallery card. `record` is a presets.json record. */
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
  return (
    `<article class="gallery-card" data-preset="${escapeHtml(record.name)}" data-natural="${escapeHtml(record.natural ?? "none")}">` +
    `<div class="sample">${sampleHtml(record.name)}</div>` +
    `<h3>${escapeHtml(titleCase(record.name))}</h3>` +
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
 * Render the whole gallery from the presets.json records.
 * Throws on a missing, empty, or malformed list — never an empty grid.
 */
export function renderGallery(presets) {
  if (!Array.isArray(presets) || presets.length === 0) {
    throw new Error(
      "renderGallery: presets.json has no presets — refusing to render an empty gallery",
    );
  }
  const cards = presets.map((record) => renderCard(record)).join("\n");
  return `<div class="gallery-grid" id="gallery-grid">\n${cards}\n</div>`;
}
