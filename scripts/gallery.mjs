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
  const hasDirection = record.natural === "in" || record.natural === "out";
  const directionLabel = record.natural === "in" ? "In" : "Out";
  const configId = `card-config-${record.name}`;
  return (
    `<article class="gallery-card" data-preset="${escapeHtml(record.name)}">` +
    `<div class="sample">${sampleHtml(record.name)}</div>` +
    `<h3>${escapeHtml(titleCase(record.name))}</h3>` +
    `<p class="family">${escapeHtml(titleCase(record.family))}</p>` +
    `<p class="description">${escapeHtml(record.description)}</p>` +
    `<pre class="card-config" id="${configId}">${escapeHtml(JSON.stringify(config))}</pre>` +
    `<p class="card-actions">` +
    `<button type="button" data-gallery-play>Play</button>` +
    (hasDirection
      ? `<button type="button" data-gallery-direction aria-label="Toggle direction">${escapeHtml(directionLabel)}</button>`
      : `<button type="button" data-gallery-direction hidden aria-label="Toggle direction">${escapeHtml(directionLabel)}</button>`) +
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
