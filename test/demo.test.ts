// @vitest-environment jsdom
// Demo tests (demo spec §10.1, step 11).
//
// jsdom pins wiring, not paint (§16): the WAAPI fake (`./waapi`)
// records every `animate()` call and models the platform contract.
// Nothing here asserts how motion looks — only that the right cards
// render, the right configs validate and run, the copy-attributes
// mapping round-trips, and the player math is exact.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  compile,
  EASING_VALUES,
  resolvePreset,
  totalDuration,
  validate,
  type AnimationConfig,
  type SequenceConfig,
} from "@samirdamle/animin";
import "@samirdamle/animin/presets";
import { parseAttributes, parseSequenceString } from "../src/scan";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";
import {
  DIRECTIONS,
  PANEL_DEFAULTS,
  PANEL_SLIDER_DEFAULT_INDEX,
  PANEL_SLIDER_STOPS,
  cardConfig,
  cardRecords,
  effectiveDefaults,
  EASING_BUTTONS,
  groupCardFor,
  renderGallery,
  renderCard,
  renderPanel,
  usesDistance,
} from "../scripts/gallery.mjs";
import {
  configToAttributes,
  parseEditor,
  wirePlayground,
} from "../demo/src/playground";
import {
  GALLERY_CARD_COUNT,
  PLAY_CASCADE_MS,
  cardShownConfig,
  sampleElement,
  wireGallery,
} from "../demo/src/gallery";
import {
  effectiveDegradation,
  motionConfig,
  wireCopyButtons,
  wireMotionToggle,
} from "../demo/src/chrome";
import {
  HERO_TIMELINE,
  SCENE_A_TIMELINE,
  wireHero,
} from "../demo/src/scenes/hero";
import { DECK_TIMELINES, wireDeck } from "../demo/src/scenes/presentation";
import { CM_TIMELINE, wireExplainer } from "../demo/src/scenes/explainer";
import { wireStory } from "../demo/src/scenes/story";
import { UI_CONFIGS, wireUi } from "../demo/src/scenes/ui";
import { COVERFLOW_OPTIONS, wireCoverflow } from "../demo/src/scenes/coverflow";
import {
  EXPLAINER60_CHAPTERS,
  EXPLAINER60_TIMELINE,
} from "../demo/src/scenes/explainer60";
import { formatTime, wirePlayer } from "../demo/src/player";

const PRESETS = (
  JSON.parse(readFileSync(join(process.cwd(), "presets.json"), "utf8")) as {
    presets: {
      name: string;
      family: string;
      description: string;
      natural: "in" | "out" | null;
      defaults: Record<string, unknown>;
      effects: unknown[];
    }[];
  }
).presets;
const PRESET_NAMES = new Set(PRESETS.map((p) => p.name));

function everyStepHasDuration(steps: unknown[]): boolean {
  return steps.every((step) => {
    const s = step as { config?: Record<string, unknown> };
    if (s.config === undefined) return false;
    if ("steps" in s.config) {
      return everyStepHasDuration(
        (s.config as { steps: unknown[] }).steps,
      );
    }
    return s.config.duration !== undefined;
  });
}

/** jsdom has no SVG geometry API: draw-in measures the path with
 *  getTotalLength(), so stub it whenever the gallery is mounted for a
 *  test that runs tiles. Play / Loop / push-button taps run ALL 23
 *  tiles now (#91), so the draw-in tile runs on every such tap —
 *  without the stub its run throws inside the cascade timer. */
function stubDrawInGeometry(): void {
  const drawIn = document.querySelector(
    '.gallery-card[data-preset="draw-in"] .sample-svg path',
  ) as unknown as { getTotalLength: () => number } | null;
  if (drawIn) drawIn.getTotalLength = () => 100;
}

/** Render + wire the gallery for a wiring test. */
function mountGallery(): void {
  document.body.innerHTML = renderGallery(PRESETS);
  stubDrawInGeometry();
  wireGallery();
}

/** One Play / Loop-on / push-button replay makes this many animate()
 *  calls: 23 tiles, and assemble fans out over its three child
 *  squares instead of animating the container once (+2). */
const GALLERY_RUN_CALLS = GALLERY_CARD_COUNT + 2;

beforeEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  resetWaapi();
  installWaapi();
  // The demo's motion toggle reads matchMedia; jsdom has none.
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// --- Gallery generation (§3.2, §6.1) --------------------------------------

describe("gallery generation", () => {
  it("renders 23 cards for 27 presets (direction groups fold 4 away, #68, #110, #146)", () => {
    const html = renderGallery(PRESETS);
    const count = (html.match(/data-preset="/g) ?? []).length;
    expect(count).toBe(23);
    expect(cardRecords(PRESETS)).toHaveLength(23);
    expect(GALLERY_CARD_COUNT).toBe(23);
    expect(PRESETS.length).toBe(27);
  });

  it("throws instead of rendering an empty gallery", () => {
    expect(() => renderGallery([])).toThrow(/no presets/);
    expect(() => renderGallery(null as unknown as [])).toThrow(/no presets/);
  });

  it("throws when a direction group's member preset is missing (#68)", () => {
    const withoutFadeLeft = PRESETS.filter((p) => p.name !== "fade-left");
    expect(() => renderGallery(withoutFadeLeft)).toThrow(
      /direction group "fade" is missing preset fade-left/,
    );
    const withoutWipeOut = PRESETS.filter((p) => p.name !== "wipe-out");
    expect(() => renderGallery(withoutWipeOut)).toThrow(
      /direction group "wipe" is missing preset wipe-out/,
    );
  });

  it("every card renders with the right name, family, and config — and no controls of its own (#91)", () => {
    for (const record of cardRecords(PRESETS)) {
      const host = document.createElement("div");
      host.innerHTML = renderCard(record);
      const card = host.firstElementChild as Element;
      expect(card.getAttribute("data-preset")).toBe(record.name);
      expect(card.querySelector("h3")?.textContent).toBe(
        record.cardTitle ?? record.name[0]?.toUpperCase() + record.name.slice(1),
      );
      expect(card.querySelector(".family")?.textContent).toBe(
        record.family[0]?.toUpperCase() + record.family.slice(1),
      );
      expect(card.querySelector(".description")?.textContent).toBe(
        record.description,
      );
      const config = cardShownConfig(card) as Record<string, unknown> | null;
      expect(config).not.toBeNull();
      expect(config?.preset).toBe(record.name);
      // The effective defaults (§3.2, #73) with the panel defaults
      // applied (#134): duration 4000 on every card (the Ken Burns
      // card keeps its scale 1.3 demo override at the panel
      // duration), distance 100 / gap 320 where they apply.
      // `iterations` is the one key never shown (#91 — Loop owns
      // repetition): the loop presets carry it in presets.json, the
      // tile code does not.
      const { iterations: _stripped, ...shownDefaults } =
        effectiveDefaults(record);
      const expected: Record<string, unknown> = {
        preset: record.name,
        ...shownDefaults,
        duration: PANEL_DEFAULTS.duration,
      };
      if (usesDistance(record)) expected.distance = PANEL_DEFAULTS.distance;
      if (record.defaults.gap !== undefined)
        expected.gap = PANEL_DEFAULTS.gap;
      expect(config?.iterations).toBeUndefined();
      // At-rest identity (§6.1, #134): exactly the expected config —
      // no extra keys at rest.
      expect(config).toEqual(expected);
      // No controls live on the cards (#91): every control is in the
      // single panel rendered once by renderPanel().
      expect(card.querySelector(".card-controls")).toBeNull();
      expect(card.querySelector("[data-control]")).toBeNull();
      expect(card.querySelector("[data-gallery-play]")).toBeNull();
      expect(card.querySelector("[data-gallery-easing]")).toBeNull();
      expect(card.querySelector("[data-gallery-mode]")).toBeNull();
      expect(card.querySelector("[data-gallery-direction]")).toBeNull();
      // The runtime reads applicability from the tile's data
      // attributes (scripts/gallery.mjs is the single source):
      // whether distance / gap apply, and how a panel Direction tap
      // lands on it. Duration has no per-tile clamp (#94) — the
      // shared slider range applies to every tile, so no
      // `data-duration-max` is rendered.
      expect(card.hasAttribute("data-duration-max")).toBe(false);
      expect(card.hasAttribute("data-uses-distance")).toBe(
        usesDistance(record),
      );
      expect(card.hasAttribute("data-has-gap")).toBe(
        record.defaults.gap !== undefined,
      );
      if (record.direction) {
        expect(card.getAttribute("data-direction-kind")).toBe(
          record.direction.kind,
        );
        expect(JSON.parse(card.getAttribute("data-direction-map") ?? "")).toEqual(
          record.direction.map,
        );
      } else {
        expect(card.hasAttribute("data-direction-kind")).toBe(false);
        expect(card.hasAttribute("data-direction-map")).toBe(false);
      }
    }
  });

  it("sample elements are boring by design, except the three special cases", () => {
    document.body.innerHTML = renderGallery(PRESETS);
    for (const card of Array.from(document.querySelectorAll(".gallery-card"))) {
      const name = (card as HTMLElement).dataset.preset ?? "";
      const sample = sampleElement(card);
      expect(sample).not.toBeNull();
      if (name === "draw-in") {
        expect((sample as Element).tagName.toLowerCase()).toBe("path");
      } else if (name === "assemble") {
        expect((sample as Element).classList.contains("assemble-sample")).toBe(true);
      } else if (name === "marquee") {
        expect((sample as Element).classList.contains("sample-marquee")).toBe(true);
      } else {
        expect((sample as Element).classList.contains("sample-square")).toBe(true);
      }
    }
  });

  it("every card config validates", () => {
    for (const record of cardRecords(PRESETS)) {
      const card = document.createElement("div");
      card.innerHTML = renderCard(record);
      const config = cardShownConfig(card.firstElementChild as Element);
      expect(config).not.toBeNull();
      expect(validate(config).valid).toBe(true);
    }
  });

  it("gradient-fade tile (#146): Direction key all four ways, no distance/gap", () => {
    const card = cardRecords(PRESETS).find(
      (c) => c.name === "gradient-fade",
    );
    expect(card).toBeDefined();
    expect(card?.cardTitle).toBe("Gradient fade");
    expect(card?.direction).toEqual({
      kind: "key",
      map: { up: "top", down: "bottom", left: "left", right: "right" },
      initial: "down",
    });
    expect(usesDistance(card)).toBe(false);
    expect(card?.defaults.gap).toBeUndefined();
    const shown = cardConfig(card);
    expect(shown).toMatchObject({
      preset: "gradient-fade",
      direction: "bottom",
      softness: 0.35,
      duration: 4000,
    });
    expect(shown.distance).toBeUndefined();
    expect(shown.gap).toBeUndefined();
  });

  it("direction groups: Fade swaps the preset, Wipe sets the key, slide-out is Left/Right only (#68, #91)", () => {
    // Record level — which maps exist and how they fold the catalogue.
    const fade = cardRecords(PRESETS).find((r) => r.cardTitle === "Directional fade");
    expect(fade?.name).toBe("fade-up");
    expect(fade?.direction).toEqual({
      kind: "preset",
      map: {
        up: "fade-up",
        down: "fade-down",
        left: "fade-left",
        right: "fade-right",
      },
      initial: "up",
    });
    const wipe = cardRecords(PRESETS).find((r) => r.cardTitle === "Wipe");
    expect(wipe?.name).toBe("wipe-in");
    expect(wipe?.direction).toEqual({
      kind: "key",
      map: { up: "top", down: "bottom", left: "left", right: "right" },
      initial: "down",
    });
    expect(cardRecords(PRESETS).map((r) => r.name)).not.toContain("fade-down");
    expect(cardRecords(PRESETS).map((r) => r.name)).not.toContain("wipe-out");
    expect(cardRecords(PRESETS)).toHaveLength(23);
    expect(DIRECTIONS).toEqual(["up", "down", "left", "right"]);

    // Rendered state (#91): the tiles carry the direction as DATA
    // (`data-direction-kind` + `data-direction-map`) for the panel to
    // read — there are no per-card Direction buttons any more. The
    // panel's own Direction group is pinned in the #91 describe.
    document.body.innerHTML = renderGallery(PRESETS);
    const fadeCard = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    expect(fadeCard.querySelector("h3")?.textContent).toBe("Directional fade");
    expect(fadeCard.dataset.directionKind).toBe("preset");
    expect(JSON.parse(fadeCard.dataset.directionMap ?? "")).toEqual({
      up: "fade-up",
      down: "fade-down",
      left: "fade-left",
      right: "fade-right",
    });

    const wipeCard = document.querySelector(
      '.gallery-card[data-preset="wipe-in"]',
    ) as HTMLElement;
    expect(wipeCard.querySelector("h3")?.textContent).toBe("Wipe");
    expect(wipeCard.dataset.directionKind).toBe("key");
    expect(JSON.parse(wipeCard.dataset.directionMap ?? "")).toEqual({
      up: "top",
      down: "bottom",
      left: "left",
      right: "right",
    });

    const slideCard = document.querySelector(
      '.gallery-card[data-preset="slide-out"]',
    ) as HTMLElement;
    expect(slideCard.dataset.directionKind).toBe("key");
    // The map carries explicit nulls for the unsupported directions
    // (up/down) — the runtime treats null as "ignored", exactly as
    // the old per-card buttons treated a null value as disabled.
    expect(JSON.parse(slideCard.dataset.directionMap ?? "")).toEqual({
      up: null,
      down: null,
      left: "left",
      right: "right",
    });

    // Page-turn (#110): own tile, Left/Right hinge only.
    const pageTurnCard = document.querySelector(
      '.gallery-card[data-preset="page-turn"]',
    ) as HTMLElement;
    expect(pageTurnCard).not.toBeNull();
    expect(pageTurnCard.dataset.directionKind).toBe("key");
    expect(JSON.parse(pageTurnCard.dataset.directionMap ?? "")).toEqual({
      up: null,
      down: null,
      left: "left",
      right: "right",
    });
    expect(pageTurnCard.dataset.natural).toBe("in");

    // Shake (#115): own tile, all four directions (Up/Down vertical).
    const shakeCard = document.querySelector(
      '.gallery-card[data-preset="shake"]',
    ) as HTMLElement;
    expect(shakeCard).not.toBeNull();
    expect(shakeCard.dataset.directionKind).toBe("key");
    expect(JSON.parse(shakeCard.dataset.directionMap ?? "")).toEqual({
      up: "top",
      down: "bottom",
      left: "left",
      right: "right",
    });
    // At rest the shown config carries the default direction.
    expect(cardShownConfig(shakeCard)?.direction).toBe("left");

    // Bounce (#116): own tile, all four directions (bounce toward
    // the edge), at rest showing the default top.
    const bounceCard = document.querySelector(
      '.gallery-card[data-preset="bounce"]',
    ) as HTMLElement;
    expect(bounceCard).not.toBeNull();
    expect(bounceCard.dataset.directionKind).toBe("key");
    expect(JSON.parse(bounceCard.dataset.directionMap ?? "")).toEqual({
      up: "top",
      down: "bottom",
      left: "left",
      right: "right",
    });
    expect(cardShownConfig(bounceCard)?.direction).toBe("top");

    // Spin (#116): own tile, Left/Right only (Right clockwise,
    // Left anticlockwise), at rest showing the default right.
    const spinCard = document.querySelector(
      '.gallery-card[data-preset="spin"]',
    ) as HTMLElement;
    expect(spinCard).not.toBeNull();
    expect(spinCard.dataset.directionKind).toBe("key");
    expect(JSON.parse(spinCard.dataset.directionMap ?? "")).toEqual({
      up: null,
      down: null,
      left: "left",
      right: "right",
    });
    expect(cardShownConfig(spinCard)?.direction).toBe("right");

    // Every other card: no direction data at all — a panel Direction
    // tap leaves its shown config untouched (pinned in the #91
    // describe's Direction test).
    const pulseCard = document.querySelector(
      '.gallery-card[data-preset="pulse"]',
    ) as HTMLElement;
    expect(pulseCard.dataset.directionKind).toBeUndefined();
    expect(pulseCard.dataset.directionMap).toBeUndefined();
  });

  it("groupCardFor names the card and the control that reaches each folded preset (#68)", () => {
    expect(groupCardFor("fade-down")).toEqual({
      card: "fade-up",
      via: "Direction: Down",
    });
    expect(groupCardFor("fade-left")).toEqual({
      card: "fade-up",
      via: "Direction: Left",
    });
    expect(groupCardFor("fade-right")).toEqual({
      card: "fade-up",
      via: "Direction: Right",
    });
    expect(groupCardFor("wipe-out")).toEqual({
      card: "wipe-in",
      via: "Mode: Exit",
    });
    expect(groupCardFor("fade-up")).toBeNull();
    expect(groupCardFor("wipe-in")).toBeNull();
    expect(groupCardFor("slide-out")).toBeNull();
    expect(groupCardFor("pulse")).toBeNull();
  });

});

// --- Gallery control sync (#86, panel #91) --------------------------------
//
// One shared control state for the gallery (#86), now driven by the
// single panel (#91): duration, distance, stagger gap, delay, easing,
// Mode, and Direction sync across all 23 cards. Direction joined the
// shared state in #91 — the per-card exception is retired. Fake timers
// are scoped to this describe: a push-button tap replays all tiles
// with a 40 ms cascade (20 pending timers), and real timers would let
// them fire into the next test's animateCalls.

describe("gallery control sync (#86, panel #91)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function allCards(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
  }

  // The slider's value is the stop index (#97); tests name the stop
  // value they mean and the helper selects its index.
  function setPanelSlider(key: string, value: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    const stops =
      PANEL_SLIDER_STOPS[key as keyof typeof PANEL_SLIDER_STOPS];
    const index = stops.indexOf(Number(value));
    if (index < 0) throw new Error(`${value} is not a ${key} stop`);
    slider.value = String(index);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** Release a panel slider (#100): the `change` event a browser
   *  fires when the thumb lifts — the auto-play trigger. */
  function releasePanelSlider(key: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function panelButton(selector: string): HTMLButtonElement {
    return document.querySelector(
      `[data-gallery-panel] ${selector}`,
    ) as HTMLButtonElement;
  }

  it("duration slider syncs code live while dragging and replays all tiles on release (#100)", () => {
    mountGallery();
    const before = animateCalls.length;
    // Dragging (`input`) updates the shown code live but does not
    // replay — the motion waits for the thumb to lift.
    setPanelSlider("duration", "2000");
    expect(animateCalls.length).toBe(before);
    expect(
      document.querySelector('[data-panel-value="duration"]')?.textContent,
    ).toBe("2000 ms");
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(2000);
    }
    // Release (`change`) replays all 23 tiles with the cascade, tile
    // 0 synchronously, every run at the shown 2000 ms (code == run).
    releasePanelSlider("duration");
    expect(animateCalls.length).toBe(before + 1);
    expect(animateCalls[before].target).toBe(
      sampleElement(allCards()[0]),
    );
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    expect(
      animateCalls.slice(before).every((c) => c.options.duration === 2000),
    ).toBe(true);
  });

  it("easing button in the panel syncs every card's shown code and replays all tiles with the cascade", () => {
    mountGallery();
    const linear = panelButton('[data-panel-easing="linear"]');
    const smooth = panelButton('[data-panel-easing="smooth"]');
    const before = animateCalls.length;
    linear.click();
    // The first tile fires at once (t = 0); the rest stagger at
    // 40 ms. The last call so far is tile 0's — linear, on the first
    // card's sample.
    expect(animateCalls.length).toBe(before + 1);
    expect(animateCalls.at(-1)?.target).toBe(
      sampleElement(allCards()[0]),
    );
    // The easing rides the keyframes (§4.3, #94): the animation-level
    // easing is linear, so the run's easing is read off the first
    // keyframe's segment easing.
    expect(animateCalls.at(-1)?.keyframes[0].easing).toBe("linear");
    expect(animateCalls.at(-1)?.options.easing).toBe("linear");
    expect(linear.getAttribute("aria-pressed")).toBe("true");
    expect(smooth.getAttribute("aria-pressed")).toBe("false");
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.easing).toBe("linear");
    }
    expect(
      animateCalls
        .slice(before)
        .every((c) => c.keyframes[0].easing === "linear"),
    ).toBe(true);
    expect(
      animateCalls.slice(before).every((c) => c.options.easing === "linear"),
    ).toBe(true);
  });

  it("distance, stagger gap, and delay sync; delay 0 removes the key on all cards", () => {
    mountGallery();
    const assemble = document.querySelector(
      '.gallery-card[data-preset="assemble"]',
    ) as HTMLElement;
    setPanelSlider("distance", "50");
    for (const card of allCards()) {
      if (card.dataset.usesDistance === "true") {
        // The parameter applies to this preset: the sync writes it.
        expect(cardShownConfig(card)?.distance).toBe(50);
      } else {
        // The parameter does not apply: the sync skips the card —
        // no key added.
        expect(cardShownConfig(card)?.distance).toBeUndefined();
      }
    }
    expect(
      document.querySelector('[data-panel-value="distance"]')?.textContent,
    ).toBe("50 px");
    // Stagger gap applies only to assemble — the only card whose
    // defaults carry `gap` — so syncing it changes that card alone.
    setPanelSlider("gap", "160");
    expect(cardShownConfig(assemble)?.gap).toBe(160);
    for (const card of allCards()) {
      if (card === assemble) continue;
      expect(cardShownConfig(card)?.gap).toBeUndefined();
    }
    setPanelSlider("delay", "500");
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.delay).toBe(500);
    }
    setPanelSlider("delay", "0");
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.delay).toBeUndefined();
    }
    expect(
      document.querySelector('[data-panel-value="delay"]')?.textContent,
    ).toBe("0 ms");
  });

  it("Mode syncs across cards and respects each card's natural: Exit then Enter", () => {
    mountGallery();
    const exit = panelButton('[data-panel-mode="out"]');
    const enter = panelButton('[data-panel-mode="in"]');
    exit.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(exit.getAttribute("aria-pressed")).toBe("true");
    expect(enter.getAttribute("aria-pressed")).toBe("false");
    for (const card of allCards()) {
      const natural = (card as HTMLElement).dataset.natural ?? "none";
      if (natural !== "in" && natural !== "out") {
        // Direction-neutral card: mode is ignored, the sync skips it.
        expect(cardShownConfig(card)?.mode).toBeUndefined();
        continue;
      }
      if (natural === "out") expect(cardShownConfig(card)?.mode).toBeUndefined();
      else expect(cardShownConfig(card)?.mode).toBe("out");
    }
    enter.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(enter.getAttribute("aria-pressed")).toBe("true");
    expect(exit.getAttribute("aria-pressed")).toBe("false");
    for (const card of allCards()) {
      const natural = (card as HTMLElement).dataset.natural ?? "none";
      if (natural !== "in" && natural !== "out") continue;
      if (natural === "in") expect(cardShownConfig(card)?.mode).toBeUndefined();
      else expect(cardShownConfig(card)?.mode).toBe("in");
    }
  });

  it("duration is not clamped per tile: 8000 on the panel is 8000 on every card (#94)", () => {
    mountGallery();
    setPanelSlider("duration", "8000");
    // The shared duration stop applies to every tile (#97, #94):
    // the 600 ms-default fade runs at 8000, the 5000 ms ken-burns
    // runs at 8000, and the panel readout shows the shared value.
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(8000);
    }
    expect(
      document.querySelector('[data-panel-value="duration"]')?.textContent,
    ).toBe("8000 ms");
  });

  it("Direction is panel state: swapping the Fade preset changes no other card's preset, and synced values survive the swap", () => {
    mountGallery();
    const fade = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const wipe = document.querySelector(
      '.gallery-card[data-preset="wipe-in"]',
    ) as HTMLElement;
    const slide = document.querySelector(
      '.gallery-card[data-preset="slide-out"]',
    ) as HTMLElement;
    const shake = document.querySelector(
      '.gallery-card[data-preset="shake"]',
    ) as HTMLElement;
    const bounce = document.querySelector(
      '.gallery-card[data-preset="bounce"]',
    ) as HTMLElement;
    const spin = document.querySelector(
      '.gallery-card[data-preset="spin"]',
    ) as HTMLElement;
    const gradient = document.querySelector(
      '.gallery-card[data-preset="gradient-fade"]',
    ) as HTMLElement;
    setPanelSlider("duration", "2000");
    const before = new Map(
      allCards().map((card) => [
        card,
        card.querySelector(".card-config")?.textContent,
      ]),
    );
    const left = panelButton('[data-panel-direction="left"]');
    left.click();
    expect(cardShownConfig(fade)?.preset).toBe("fade-left");
    expect(cardShownConfig(fade)?.duration).toBe(2000);
    // The direction-aware tiles follow the shared Direction — that
    // is the specified behaviour (#91), not a sync leak: the Wipe
    // edge moves to "left", slide-out already shows "left".
    expect(cardShownConfig(wipe)?.direction).toBe("left");
    expect(cardShownConfig(slide)?.direction).toBe("left");
    expect(cardShownConfig(shake)?.direction).toBe("left");
    expect(cardShownConfig(bounce)?.direction).toBe("left");
    expect(cardShownConfig(spin)?.direction).toBe("left");
    expect(cardShownConfig(gradient)?.direction).toBe("left");
    // Every other card keeps its preset and its config exactly.
    for (const card of allCards()) {
      if (
        card === fade ||
        card === wipe ||
        card === slide ||
        card === shake ||
        card === bounce ||
        card === spin ||
        card === gradient
      )
        continue;
      const beforeConfig = JSON.parse(
        before.get(card) ?? "{}",
      ) as { preset?: string };
      expect(cardShownConfig(card)?.preset).toBe(beforeConfig.preset);
      expect(card.querySelector(".card-config")?.textContent).toBe(
        before.get(card),
      );
    }
  });

  it("panel Direction drives the Shake tile all four ways and replays it (#115)", () => {
    mountGallery();
    const shake = document.querySelector(
      '.gallery-card[data-preset="shake"]',
    ) as HTMLElement;
    const pulse = document.querySelector(
      '.gallery-card[data-preset="pulse"]',
    ) as HTMLElement;
    const pulseBefore = pulse.querySelector(".card-config")?.textContent;
    expect(cardShownConfig(shake)?.direction).toBe("left");

    const cases = [
      // Peak amplitude is the applied distance default, 100 px (#134).
      ["up", "top", "translate(0px, -100px)"],
      ["down", "bottom", "translate(0px, -100px)"],
      ["right", "right", "translate(-100px, 0px)"],
      ["left", "left", "translate(-100px, 0px)"],
    ] as const;
    for (const [button, direction, peak] of cases) {
      const before = animateCalls.length;
      panelButton(`[data-panel-direction="${button}"]`).click();
      // Shown code carries the direction (code == run).
      expect(cardShownConfig(shake)?.direction).toBe(direction);
      expect(shake.querySelector(".card-config")?.textContent).toContain(
        `"direction":"${direction}"`,
      );
      expect(
        shake.querySelector(".card-config-preview")?.textContent,
      ).toContain(`"direction":"${direction}"`);
      // Auto-play (#100): the tap replays all tiles; the Shake run's
      // keyframes peak on the selected axis.
      vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
      const shakeRun = animateCalls
        .slice(before)
        .find((c) => c.target === sampleElement(shake));
      expect(shakeRun).toBeDefined();
      expect(
        shakeRun?.keyframes.map((k) => k.transform),
      ).toContain(peak);
      // A non-direction-aware tile is untouched.
      expect(pulse.querySelector(".card-config")?.textContent).toBe(
        pulseBefore,
      );
    }
  });

  it("panel Direction drives the Bounce tile all four ways and the Spin tile Left/Right, ignoring Up/Down (#116)", () => {
    mountGallery();
    const bounce = document.querySelector(
      '.gallery-card[data-preset="bounce"]',
    ) as HTMLElement;
    const spin = document.querySelector(
      '.gallery-card[data-preset="spin"]',
    ) as HTMLElement;
    const pulse = document.querySelector(
      '.gallery-card[data-preset="pulse"]',
    ) as HTMLElement;
    const pulseBefore = pulse.querySelector(".card-config")?.textContent;
    expect(cardShownConfig(bounce)?.direction).toBe("top");
    expect(cardShownConfig(spin)?.direction).toBe("right");

    const bounceCases = [
      // Peak travel is the applied distance default, 100 px (#134).
      ["down", "bottom", "translate(0px, 100px)"],
      ["right", "right", "translate(100px, 0px)"],
      ["left", "left", "translate(-100px, 0px)"],
      ["up", "top", "translate(0px, -100px)"],
    ] as const;
    for (const [button, direction, peak] of bounceCases) {
      const before = animateCalls.length;
      panelButton(`[data-panel-direction="${button}"]`).click();
      expect(cardShownConfig(bounce)?.direction).toBe(direction);
      expect(bounce.querySelector(".card-config")?.textContent).toContain(
        `"direction":"${direction}"`,
      );
      vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
      const bounceRun = animateCalls
        .slice(before)
        .find((c) => c.target === sampleElement(bounce));
      expect(bounceRun).toBeDefined();
      expect(bounceRun?.keyframes.map((k) => k.transform)).toContain(peak);
      expect(pulse.querySelector(".card-config")?.textContent).toBe(
        pulseBefore,
      );
    }

    // Spin: Left is anticlockwise, Right clockwise; Up/Down are
    // ignored (shown config unchanged, slide-out precedent).
    const spinCases = [
      ["left", "left", "rotate(-360deg)"],
      ["right", "right", "rotate(360deg)"],
    ] as const;
    for (const [button, direction, end] of spinCases) {
      const before = animateCalls.length;
      panelButton(`[data-panel-direction="${button}"]`).click();
      expect(cardShownConfig(spin)?.direction).toBe(direction);
      expect(spin.querySelector(".card-config")?.textContent).toContain(
        `"direction":"${direction}"`,
      );
      vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
      const spinRun = animateCalls
        .slice(before)
        .find((c) => c.target === sampleElement(spin));
      expect(spinRun).toBeDefined();
      expect(spinRun?.keyframes.map((k) => k.transform)).toContain(end);
    }
    for (const button of ["up", "down"] as const) {
      panelButton(`[data-panel-direction="${button}"]`).click();
      // Ignored: still clockwise right, config untouched for the key.
      expect(cardShownConfig(spin)?.direction).toBe("right");
    }
  });

  it("at-rest identity holds after a round-trip: synced delay and mode return to absent, duration stays shared", () => {
    mountGallery();
    // Fresh render: every card shows exactly its defaults.
    for (const record of cardRecords(PRESETS)) {
      const card = document.querySelector(
        `.gallery-card[data-preset="${record.name}"]`,
      ) as HTMLElement;
      expect(cardShownConfig(card)).toEqual(cardConfig(record));
    }
    setPanelSlider("duration", "2000");
    setPanelSlider("delay", "500");
    panelButton('[data-panel-mode="out"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    panelButton('[data-panel-mode="in"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    setPanelSlider("delay", "0");
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.delay).toBeUndefined();
      const natural = (card as HTMLElement).dataset.natural ?? "none";
      if (natural !== "in" && natural !== "out") continue;
      // Back to the natural direction: the mode key is gone on the
      // cards whose natural is "in", present as "in" on the rest.
      if (natural === "in") expect(cardShownConfig(card)?.mode).toBeUndefined();
      else expect(cardShownConfig(card)?.mode).toBe("in");
      // Duration is a defaults key, not a conditional one: the shared
      // value stays everywhere it applies.
      expect(cardShownConfig(card)?.duration).toBe(2000);
    }
  });
});

// --- Single shared panel (issue #91) --------------------------------------
//
// One panel for the whole gallery (sticky left column at ≥ 1100 px,
// bottom sheet + bottom bar below it), one shared state, Loop owning
// repetition. Fake timers are scoped to this describe for the same
// reason as the #86 describe — Play / Loop-on / push-button taps
// replay all tiles with a 40 ms cascade.

describe("single shared panel (issue #91)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function allCards(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
  }

  // The slider's value is the stop index (#97); tests name the stop
  // value they mean and the helper selects its index.
  function setPanelSlider(key: string, value: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    const stops =
      PANEL_SLIDER_STOPS[key as keyof typeof PANEL_SLIDER_STOPS];
    const index = stops.indexOf(Number(value));
    if (index < 0) throw new Error(`${value} is not a ${key} stop`);
    slider.value = String(index);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** Release a panel slider (#100): the `change` event a browser
   *  fires when the thumb lifts — the auto-play trigger. */
  function releasePanelSlider(key: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function panelButton(selector: string): HTMLButtonElement {
    return document.querySelector(
      `[data-gallery-panel] ${selector}`,
    ) as HTMLButtonElement;
  }

  function panelPlay(): HTMLButtonElement {
    return document.querySelector(
      "[data-panel-play]",
    ) as HTMLButtonElement;
  }

  it("the panel carries the locked inventory, rendered once, and no card carries controls", () => {
    const html = renderGallery(PRESETS);
    expect((html.match(/data-gallery-panel/g) ?? []).length).toBe(1);
    expect((html.match(/data-panel-play/g) ?? []).length).toBe(2);
    // One panel per page, not one per card.
    expect((html.match(/data-control="/g) ?? []).length).toBe(0);
    expect((html.match(/data-gallery-play/g) ?? []).length).toBe(0);
    expect((html.match(/card-controls/g) ?? []).length).toBe(0);
    const host = document.createElement("div");
    host.innerHTML = renderPanel();
    const panel = host.firstElementChild as Element;
    // Four six-stop sliders (#97): index ranges (min 0, max 5,
    // step 1) starting at the applied defaults (#134) duration
    // 4000 ms, distance 100 px, gap 320 ms, delay 0. The exact
    // ladders are pinned in the #97 describe below.
    const sliders = Array.from(
      panel.querySelectorAll('input[type="range"]'),
    ) as HTMLInputElement[];
    expect(sliders.map((s) => s.dataset.panelControl)).toEqual([
      "duration",
      "distance",
      "gap",
      "delay",
    ]);
    for (const slider of sliders) {
      expect([slider.min, slider.max, slider.step]).toEqual(["0", "5", "1"]);
    }
    const byKey = (key: string) =>
      panel.querySelector(
        `[data-panel-control="${key}"]`,
      ) as HTMLInputElement;
    expect(byKey("duration").value).toBe("4");
    expect(byKey("distance").value).toBe("4");
    expect(byKey("gap").value).toBe("4");
    expect(byKey("delay").value).toBe("0");
    expect(panel.querySelector('[data-panel-value="duration"]')?.textContent).toBe("4000 ms");
    expect(panel.querySelector('[data-panel-value="distance"]')?.textContent).toBe("100 px");
    expect(panel.querySelector('[data-panel-value="gap"]')?.textContent).toBe("320 ms");
    expect(panel.querySelector('[data-panel-value="delay"]')?.textContent).toBe("0 ms");
    // Easing: the seven built-ins in segmented-block order (#98),
    // cross-checked against the library's locked set (§7).
    const easing = Array.from(
      panel.querySelectorAll("[data-panel-easing]"),
    ) as HTMLButtonElement[];
    expect(easing.map((b) => b.dataset.panelEasing)).toEqual(EASING_BUTTONS);
    expect(new Set(easing.map((b) => b.dataset.panelEasing))).toEqual(
      new Set(Object.keys(EASING_VALUES)),
    );
    // Mode Enter / Exit; Direction Up / Down / Left / Right.
    expect(
      Array.from(panel.querySelectorAll("[data-panel-mode]")).map(
        (b) => (b as HTMLButtonElement).textContent,
      ),
    ).toEqual(["Enter", "Exit"]);
    expect(
      Array.from(panel.querySelectorAll("[data-panel-direction]")).map(
        (b) => (b as HTMLButtonElement).textContent,
      ),
    ).toEqual(["Up", "Down", "Left", "Right"]);
    // Loop toggle + Play.
    expect(panel.querySelector("[data-panel-loop]")?.textContent).toBe("Loop");
    expect(panel.querySelector("[data-panel-play]")?.textContent).toBe("Play");
  });

  it("Direction, Mode, and Easing are segmented groups; Loop and Play stay standalone (#98)", () => {
    const host = document.createElement("div");
    host.innerHTML = renderPanel();
    const panel = host.firstElementChild as Element;
    const group = (label: string) =>
      panel.querySelector(
        `.segmented-group[aria-label="${label}"]`,
      ) as Element;
    // Direction and Mode: one segmented row each, buttons in order.
    expect(
      Array.from(
        group("Direction").querySelectorAll(
          ".segmented > [data-panel-direction]",
        ),
      ).map((b) => (b as HTMLButtonElement).textContent),
    ).toEqual(["Up", "Down", "Left", "Right"]);
    expect(
      Array.from(
        group("Mode").querySelectorAll(".segmented > [data-panel-mode]"),
      ).map((b) => (b as HTMLButtonElement).textContent),
    ).toEqual(["Enter", "Exit"]);
    // Easing: a two-row block, full names, locked row split.
    const easingRows = Array.from(
      group("Easing").querySelectorAll(".segmented-easing .segmented-row"),
    );
    expect(easingRows).toHaveLength(2);
    expect(
      easingRows.map((row) =>
        Array.from(row.querySelectorAll("[data-panel-easing]")).map(
          (b) => (b as HTMLButtonElement).textContent,
        ),
      ),
    ).toEqual([
      ["Linear", "Ease", "Ease-in", "Ease-out"],
      ["Ease-in-out", "Smooth", "Overshoot"],
    ]);
    // Loop and Play are not inside any segmented group.
    expect(panel.querySelector(".segmented [data-panel-loop]")).toBeNull();
    expect(panel.querySelector(".segmented [data-panel-play]")).toBeNull();
    // The radius/border rule is pinned in CSS + tokens + spec: shared
    // borders (no gaps), 10px only on outer ends/corners, square
    // interior corners, pressed state intact.
    const css = readFileSync(
      join(process.cwd(), "demo", "src", "styles.css"),
      "utf8",
    );
    expect(css).toContain(".gallery-panel .segmented { display: flex;");
    expect(css).toContain(
      ".gallery-panel .segmented button { flex: 1 1 0; min-width: 0; border-radius: 0;",
    );
    expect(css).toContain(
      ".gallery-panel .segmented button + button { margin-left: -1px; }",
    );
    expect(css).toContain(
      ".gallery-panel .segmented > button:first-child { border-top-left-radius: var(--dm-radius-segmented); border-bottom-left-radius: var(--dm-radius-segmented); }",
    );
    expect(css).toContain(
      ".gallery-panel .segmented > button:last-child { border-top-right-radius: var(--dm-radius-segmented); border-bottom-right-radius: var(--dm-radius-segmented); }",
    );
    expect(css).toContain(
      ".gallery-panel .segmented-row + .segmented-row { margin-top: -1px; }",
    );
    for (const corner of [
      ".segmented-easing .segmented-row:first-child button:first-child { border-top-left-radius: var(--dm-radius-segmented); }",
      ".segmented-easing .segmented-row:first-child button:last-child { border-top-right-radius: var(--dm-radius-segmented); }",
      ".segmented-easing .segmented-row:last-child button:first-child { border-bottom-left-radius: var(--dm-radius-segmented); }",
      ".segmented-easing .segmented-row:last-child button:last-child { border-bottom-right-radius: var(--dm-radius-segmented); }",
    ]) {
      expect(css).toContain(corner);
    }
    expect(css).toContain('button[aria-pressed="true"]');
    const tokens = readFileSync(
      join(process.cwd(), "demo", "src", "tokens.css"),
      "utf8",
    );
    expect(tokens).toContain("--dm-radius-segmented: 10px;");
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain("Segmented groups (#98)");
    expect(demoSpec).toContain("10 px border radius only at the ends");
    expect(demoSpec).toContain(
      "row 1 Linear / Ease / Ease-in / Ease-out, row 2 Ease-in-out / Smooth / Overshoot",
    );
  });

  it("at rest no push button is pressed, the bar reads the applied duration default, and Play is visible (#134)", () => {
    mountGallery();
    const panel = document.querySelector("[data-gallery-panel]") as Element;
    for (const button of Array.from(
      panel.querySelectorAll(
        "[data-panel-easing], [data-panel-mode], [data-panel-direction], [data-panel-loop]",
      ),
    ) as HTMLButtonElement[]) {
      expect(button.getAttribute("aria-pressed")).toBe("false");
    }
    expect(
      document.querySelector("[data-bar-readout]")?.textContent,
    ).toBe("4000 ms");
    for (const button of Array.from(
      document.querySelectorAll("[data-panel-play]"),
    ) as HTMLButtonElement[]) {
      expect(button.hidden).toBe(false);
    }
  });

  it("Play replays all 23 tiles with a fixed 40 ms cascade in tile order", () => {
    mountGallery();
    expect(PLAY_CASCADE_MS).toBe(40);
    const before = animateCalls.length;
    panelPlay().click();
    // Tile 0 fires at once (t = 0); the rest stagger at 40 ms.
    expect(animateCalls.length).toBe(before + 1);
    expect(animateCalls[before].target).toBe(
      sampleElement(allCards()[0]),
    );
    vi.advanceTimersByTime(PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + 2);
    expect(animateCalls[before + 1].target).toBe(
      sampleElement(allCards()[1]),
    );
    vi.advanceTimersByTime(21 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    // The first run of each tile starts in tile order: the first
    // animate() call belonging to a tile — the call on its sample,
    // or, for assemble, on one of its child squares (its run fans
    // out over the three children) — is strictly increasing down the
    // tile list.
    const firstRuns = allCards().map((card) => {
      const sample = sampleElement(card);
      return animateCalls.findIndex(
        (c, i) =>
          i >= before &&
          (c.target === sample || (sample?.contains(c.target) ?? false)),
      );
    });
    expect(firstRuns.every((i) => i >= 0)).toBe(true);
    expect(firstRuns).toEqual([...firstRuns].sort((a, b) => a - b));
    // A second Play cancels the pending cascade and restarts it —
    // no tile runs twice from one press.
    panelPlay().click();
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS + 1);
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + 2 * GALLERY_RUN_CALLS);
  });

  it("Loop on repeats all 23; Loop off plays once — including the loop presets", () => {
    mountGallery();
    const loop = panelButton("[data-panel-loop]");
    const plays = Array.from(
      document.querySelectorAll("[data-panel-play]"),
    ) as HTMLButtonElement[];
    const before = animateCalls.length;
    loop.click();
    expect(loop.getAttribute("aria-pressed")).toBe("true");
    // Play is visible only while Loop is off — both buttons hide.
    for (const button of plays) expect(button.hidden).toBe(true);
    expect(
      document.querySelector("[data-bar-readout]")?.textContent,
    ).toBe("Looping");
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    // Every run carries infinite iterations at the WAAPI level —
    // including float / spin / marquee / ken-burns, whose shown
    // configs never carry `iterations` (the panel adds it at run
    // time only).
    expect(
      animateCalls.slice(before).every((c) => c.options.iterations === Infinity),
    ).toBe(true);
    loop.click();
    expect(loop.getAttribute("aria-pressed")).toBe("false");
    for (const button of plays) expect(button.hidden).toBe(false);
    expect(
      document.querySelector("[data-bar-readout]")?.textContent,
    ).toBe("4000 ms");
    // Loop off cancels the running loops: the tiles return to rest.
    expect(
      animateCalls.slice(before).every((c) => c.anim.calls.includes("cancel")),
    ).toBe(true);
    // And a Loop-off Play plays once — no tile repeats, not even the
    // loop presets.
    const afterOff = animateCalls.length;
    panelPlay().click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(afterOff + GALLERY_RUN_CALLS);
    expect(
      animateCalls.slice(afterOff).every((c) => c.options.iterations !== Infinity),
    ).toBe(true);
    // The bound is exact, not just "not infinite": a loop preset
    // (float) is bounded to a single iteration, while a finite preset
    // count (pulse's 2) is the preset's shape, not repetition, and
    // survives — the gallery shows each preset with panel defaults applied (§3.2, #134).
    const offFlush = animateCalls.slice(afterOff);
    const pulseCard = document.querySelector(
      '.gallery-card[data-preset="pulse"]',
    ) as HTMLElement;
    const floatCard = document.querySelector(
      '.gallery-card[data-preset="float"]',
    ) as HTMLElement;
    expect(
      offFlush.find((c) => c.target === sampleElement(pulseCard))?.options
        .iterations,
    ).toBe(2);
    expect(
      offFlush.find((c) => c.target === sampleElement(floatCard))?.options
        .iterations,
    ).toBe(1);
  });

  it("a slider release while Loop is on restarts the loops with the new value (#100)", () => {
    mountGallery();
    panelButton("[data-panel-loop]").click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const before = animateCalls.length;
    const looping = animateCalls.slice(0, before);
    // Dragging updates the code but does not restart the loops yet.
    // There is no Play while Loop is on, so the release restart is
    // the only way the new value can ever show — otherwise the panel
    // would lie (code says 2000, motion runs the at-rest default).
    setPanelSlider("duration", "2000");
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before);
    // Release restarts them: the old loops are cancelled first, then
    // every tile re-loops at the shown 2000 ms — otherwise the panel
    // would lie (code says 2000, motion runs the at-rest default).
    releasePanelSlider("duration");
    expect(
      looping.every((c) => c.anim.calls.includes("cancel")),
    ).toBe(true);
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    expect(
      animateCalls.slice(before).every((c) => c.options.duration === 2000),
    ).toBe(true);
    expect(
      animateCalls
        .slice(before)
        .every((c) => c.options.iterations === Infinity),
    ).toBe(true);
  });

  it("a change mid-run cancels the in-flight run before starting the new one (#100)", () => {
    mountGallery();
    panelPlay().click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const firstRun = animateCalls.slice();
    expect(firstRun).toHaveLength(GALLERY_RUN_CALLS);
    // A second change while the first run is still in flight: every
    // first-run animation is cancelled, then the new cascade starts
    // (tile 0 synchronously) — no two runs overlap on a tile.
    setPanelSlider("duration", "2000");
    releasePanelSlider("duration");
    expect(
      firstRun.every((c) => c.anim.calls.includes("cancel")),
    ).toBe(true);
    expect(animateCalls.length).toBe(GALLERY_RUN_CALLS + 1);
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(2 * GALLERY_RUN_CALLS);
    expect(
      animateCalls
        .slice(GALLERY_RUN_CALLS)
        .every((c) => c.options.duration === 2000),
    ).toBe(true);
    // A change mid-cascade cancels the pending starts too: Play,
    // let two tiles start, then release a slider — the remaining
    // pending starts never fire and exactly one new cascade runs.
    const before = animateCalls.length;
    panelPlay().click();
    vi.advanceTimersByTime(PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + 2);
    const pendingRun = animateCalls.slice(before);
    setPanelSlider("duration", "4000");
    releasePanelSlider("duration");
    expect(
      pendingRun.every((c) => c.anim.calls.includes("cancel")),
    ).toBe(true);
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + 2 + GALLERY_RUN_CALLS);
    expect(
      animateCalls
        .slice(before + 2)
        .every((c) => c.options.duration === 4000),
    ).toBe(true);
  });

  it("clicking a tile replays just that tile; the code and Copy button do not replay", () => {
    mountGallery();
    const card = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const before = animateCalls.length;
    // Clicking the sample replays the tile.
    (sampleElement(card) as HTMLElement).click();
    expect(animateCalls.length).toBe(before + 1);
    expect(animateCalls.at(-1)?.target).toBe(sampleElement(card));
    // Clicking the code <pre> (selecting text) does not replay.
    (card.querySelector(".card-config") as HTMLElement).click();
    expect(animateCalls.length).toBe(before + 1);
    // Clicking Copy does not replay either.
    (card.querySelector("[data-copy-from]") as HTMLButtonElement).click();
    expect(animateCalls.length).toBe(before + 1);
  });

  it("each tile's Copy button points at its own config, which is the exact shown JSON", () => {
    document.body.innerHTML = renderGallery(PRESETS);
    for (const card of allCards()) {
      const name = (card as HTMLElement).dataset.preset ?? "";
      const copy = card.querySelector("[data-copy-from]") as HTMLButtonElement;
      expect(copy?.dataset.copyFrom).toBe(`#card-config-${name}`);
      const pre = card.querySelector(".card-config") as HTMLElement;
      expect(pre?.id).toBe(`card-config-${name}`);
      expect(pre?.textContent).toBe(
        JSON.stringify(cardShownConfig(card)),
      );
    }
  });

  it("every tile renders collapsed on load: one-line preview, hidden <pre>, Show code toggle (#99)", () => {
    document.body.innerHTML = renderGallery(PRESETS);
    for (const card of allCards()) {
      const name = (card as HTMLElement).dataset.preset ?? "";
      const pre = card.querySelector(".card-config") as HTMLElement;
      const preview = card.querySelector(
        ".card-config-preview",
      ) as HTMLElement;
      const toggle = card.querySelector(
        "[data-code-toggle]",
      ) as HTMLButtonElement;
      expect(pre.hidden).toBe(true);
      expect(preview.hidden).toBe(false);
      // The preview is the same compact JSON, one line (CSS truncates).
      expect(preview.textContent).toBe(pre.textContent);
      expect(preview.textContent).not.toContain("\n");
      expect(toggle.tagName).toBe("BUTTON");
      expect(toggle.textContent).toBe("Show code");
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(toggle.getAttribute("aria-controls")).toBe(
        `card-config-${name}`,
      );
      // Copy stays visible in the collapsed state.
      expect(card.querySelector("[data-copy-from]")).not.toBeNull();
    }
  });

  it("expanding a tile shows its full code and flips the toggle; collapsing hides it again; tiles are independent (#99)", () => {
    mountGallery();
    const cards = allCards();
    const first = cards[0] as HTMLElement;
    const toggle = first.querySelector(
      "[data-code-toggle]",
    ) as HTMLButtonElement;
    toggle.click();
    expect(
      (first.querySelector(".card-config") as HTMLElement).hidden,
    ).toBe(false);
    expect(
      (first.querySelector(".card-config-preview") as HTMLElement).hidden,
    ).toBe(true);
    expect(toggle.textContent).toBe("Hide code");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    // Every other tile stays collapsed.
    for (const card of cards.slice(1)) {
      expect(
        (card.querySelector(".card-config") as HTMLElement).hidden,
      ).toBe(true);
      expect(
        card
          .querySelector("[data-code-toggle]")
          ?.getAttribute("aria-expanded"),
      ).toBe("false");
    }
    toggle.click();
    expect(
      (first.querySelector(".card-config") as HTMLElement).hidden,
    ).toBe(true);
    expect(
      (first.querySelector(".card-config-preview") as HTMLElement).hidden,
    ).toBe(false);
    expect(toggle.textContent).toBe("Show code");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("copy copies the full exact JSON while collapsed, without expanding (#99)", async () => {
    mountGallery();
    wireCopyButtons();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const card = allCards()[0] as HTMLElement;
    const expected = card.querySelector(".card-config")?.textContent;
    (card.querySelector("[data-copy-from]") as HTMLButtonElement).click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(expected);
    expect(
      (card.querySelector(".card-config") as HTMLElement).hidden,
    ).toBe(true);
  });

  it("a panel change rewrites the collapsed preview with the <pre> (#99)", () => {
    mountGallery();
    setPanelSlider("duration", "2000");
    for (const card of allCards()) {
      expect(card.querySelector(".card-config-preview")?.textContent).toBe(
        card.querySelector(".card-config")?.textContent,
      );
      expect(cardShownConfig(card)?.duration).toBe(2000);
    }
  });

  it("Direction in the panel swaps the Fade preset, sets the Wipe edge, and leaves slide-out's Up/Down ignored", () => {
    mountGallery();
    const fade = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const wipe = document.querySelector(
      '.gallery-card[data-preset="wipe-in"]',
    ) as HTMLElement;
    const slide = document.querySelector(
      '.gallery-card[data-preset="slide-out"]',
    ) as HTMLElement;
    const left = panelButton('[data-panel-direction="left"]');
    const up = panelButton('[data-panel-direction="up"]');
    const down = panelButton('[data-panel-direction="down"]');
    const right = panelButton('[data-panel-direction="right"]');
    const before = animateCalls.length;
    left.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(cardShownConfig(fade)?.preset).toBe("fade-left");
    expect(fade.dataset.preset).toBe("fade-left");
    expect(fade.querySelector(".description")?.textContent).toBe(
      "Fade in while moving left (enters from the right).",
    );
    expect(fade.querySelector("h3")?.textContent).toBe("Directional fade");
    expect(left.getAttribute("aria-pressed")).toBe("true");
    expect(up.getAttribute("aria-pressed")).toBe("false");
    expect(cardShownConfig(fade)?.distance).toBe(100);
    expect(validate(cardShownConfig(fade)).valid).toBe(true);
    expect(cardShownConfig(wipe)?.direction).toBe("left");
    // Slide-out's map has no up/down — but Up is still live in the
    // panel (shared state, never disabled); the tap replays all tiles
    // and leaves slide-out's config untouched.
    const slideBefore = slide.querySelector(".card-config")?.textContent;
    up.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(slide.querySelector(".card-config")?.textContent).toBe(slideBefore);
    expect(cardShownConfig(slide)?.direction).toBe("left");
    expect(animateCalls.length).toBeGreaterThan(before);
    right.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(cardShownConfig(slide)?.direction).toBe("right");
    expect(validate(cardShownConfig(slide)).valid).toBe(true);
    // Back to Up restores fade-up and its description; Down restores
    // the Wipe default (a defaults key, never deleted).
    up.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(cardShownConfig(fade)?.preset).toBe("fade-up");
    expect(fade.querySelector(".description")?.textContent).toBe(
      "Fade in while rising from below.",
    );
    down.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(cardShownConfig(wipe)?.direction).toBe("bottom");
    expect(cardShownConfig(wipe)).toEqual({
      preset: "wipe-in",
      duration: 4000,
      easing: "smooth",
      direction: "bottom",
    });
  });

  it("Mode buttons read Enter/Exit but the code still reads mode in/out (#68)", () => {
    mountGallery();
    const fade = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const enter = panelButton('[data-panel-mode="in"]');
    const exit = panelButton('[data-panel-mode="out"]');
    expect(enter.textContent).toBe("Enter");
    expect(exit.textContent).toBe("Exit");
    exit.click();
    expect(cardShownConfig(fade)?.mode).toBe("out");
    expect(exit.getAttribute("aria-pressed")).toBe("true");
    enter.click();
    expect(cardShownConfig(fade)?.mode).toBeUndefined();
    expect(enter.getAttribute("aria-pressed")).toBe("true");
  });

  it("configs still validate after sweeping every panel control to its extremes", () => {
    mountGallery();
    setPanelSlider("duration", "8000");
    setPanelSlider("distance", "200");
    setPanelSlider("gap", "400");
    setPanelSlider("delay", "2000");
    panelButton('[data-panel-easing="overshoot"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    panelButton('[data-panel-mode="out"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    for (const dir of ["up", "down", "left", "right"]) {
      panelButton(`[data-panel-direction="${dir}"]`).click();
      vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    }
    for (const card of allCards()) {
      const config = cardShownConfig(card);
      expect(config).not.toBeNull();
      expect(validate(config).valid).toBe(true);
    }
  });

  it("the bottom bar and sheet are gallery-scoped chrome: Controls opens, Close / scrim / Escape / swipe close", () => {
    mountGallery();
    const bar = document.querySelector("[data-gallery-bar]") as HTMLElement;
    const sheet = document.querySelector(
      "[data-gallery-sheet]",
    ) as HTMLElement;
    const scrim = document.querySelector(
      "[data-gallery-scrim]",
    ) as HTMLElement;
    const controls = document.querySelector(
      "[data-bar-controls]",
    ) as HTMLButtonElement;
    const close = document.querySelector(
      "[data-sheet-close]",
    ) as HTMLButtonElement;
    const grabber = document.querySelector(
      "[data-sheet-grabber]",
    ) as HTMLElement;
    expect(sheet.hidden).toBe(true);
    expect(scrim.hidden).toBe(true);
    expect(controls.getAttribute("aria-expanded")).toBe("false");
    // No IntersectionObserver in jsdom: the bar is visible (the
    // fallback — the gallery is in view).
    expect(bar.classList.contains("is-visible")).toBe(true);
    controls.click();
    expect(sheet.hidden).toBe(false);
    expect(scrim.hidden).toBe(false);
    expect(controls.getAttribute("aria-expanded")).toBe("true");
    expect(bar.classList.contains("is-visible")).toBe(false);
    close.click();
    expect(sheet.hidden).toBe(true);
    expect(scrim.hidden).toBe(true);
    expect(controls.getAttribute("aria-expanded")).toBe("false");
    expect(bar.classList.contains("is-visible")).toBe(true);
    controls.click();
    scrim.click();
    expect(sheet.hidden).toBe(true);
    controls.click();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape" }),
    );
    expect(sheet.hidden).toBe(true);
    // Swipe down on the grabber dismisses (a MouseEvent carries the
    // clientY the handler reads; jsdom has no PointerEvent, and the
    // real pointer path is verified in Chromium). A short swipe does
    // not dismiss.
    controls.click();
    grabber.dispatchEvent(
      new MouseEvent("pointerdown", { clientY: 100, bubbles: true }),
    );
    grabber.dispatchEvent(
      new MouseEvent("pointermove", { clientY: 130, bubbles: true }),
    );
    grabber.dispatchEvent(
      new MouseEvent("pointerup", { clientY: 130, bubbles: true }),
    );
    expect(sheet.hidden).toBe(false);
    grabber.dispatchEvent(
      new MouseEvent("pointerdown", { clientY: 100, bubbles: true }),
    );
    grabber.dispatchEvent(
      new MouseEvent("pointermove", { clientY: 220, bubbles: true }),
    );
    grabber.dispatchEvent(
      new MouseEvent("pointerup", { clientY: 220, bubbles: true }),
    );
    expect(sheet.hidden).toBe(true);
  });

  it("Play inside the sheet replays without closing it", () => {
    mountGallery();
    const sheet = document.querySelector(
      "[data-gallery-sheet]",
    ) as HTMLElement;
    const controls = document.querySelector(
      "[data-bar-controls]",
    ) as HTMLButtonElement;
    controls.click();
    expect(sheet.hidden).toBe(false);
    const before = animateCalls.length;
    // At narrow width the panel lives in the sheet, so the first
    // [data-panel-play] is the sheet's Play.
    panelPlay().click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(before + GALLERY_RUN_CALLS);
    expect(sheet.hidden).toBe(false);
  });

  it("the bar readout follows the shared state: duration, easing, then Looping", () => {
    mountGallery();
    const readout = document.querySelector("[data-bar-readout]") as Element;
    expect(readout.textContent).toBe("4000 ms");
    setPanelSlider("duration", "2000");
    expect(readout.textContent).toBe("2000 ms");
    panelButton('[data-panel-easing="linear"]').click();
    expect(readout.textContent).toBe("2000 ms · Linear");
    panelButton("[data-panel-loop]").click();
    expect(readout.textContent).toBe("Looping");
    panelButton("[data-panel-loop]").click();
    expect(readout.textContent).toBe("2000 ms · Linear");
  });

  it("one panel node, two homes: the sheet slot below 1100 px, the sidebar slot at ≥ 1100 px", () => {
    // The file's matchMedia stub is narrow (matches: false) — the
    // panel lives in the sheet slot.
    mountGallery();
    const panel = document.querySelector("[data-gallery-panel]") as Element;
    expect(panel.closest(".gallery-sheet-slot")).not.toBeNull();
    expect(panel.closest(".gallery-panel-slot")).toBeNull();
    // A wide viewport reparents the same node into the sidebar slot.
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("min-width: 1100px"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    mountGallery();
    const widePanel = document.querySelector(
      "[data-gallery-panel]",
    ) as Element;
    expect(widePanel.closest(".gallery-panel-slot")).not.toBeNull();
    expect(widePanel.closest(".gallery-sheet-slot")).toBeNull();
    expect(document.querySelectorAll("[data-gallery-panel]")).toHaveLength(1);
  });

  it("reduced motion disables Loop and Play, cancels running loops, and resumes them when switched off", () => {
    localStorage.removeItem("animin-demo-motion");
    document.body.innerHTML =
      '<button type="button" id="motion-toggle" aria-pressed="false">Reduce motion</button><p data-motion-note hidden>note</p>' +
      renderGallery(PRESETS);
    const toggle = document.querySelector(
      "#motion-toggle",
    ) as HTMLButtonElement;
    wireMotionToggle(toggle);
    stubDrawInGeometry();
    wireGallery();
    const loop = panelButton("[data-panel-loop]");
    const plays = Array.from(
      document.querySelectorAll("[data-panel-play]"),
    ) as HTMLButtonElement[];
    // Toggle off (the stub is no-preference): Loop and Play are live.
    expect(loop.disabled).toBe(false);
    for (const button of plays) expect(button.disabled).toBe(false);
    loop.click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const loopCalls = animateCalls.length;
    expect(loopCalls).toBe(GALLERY_RUN_CALLS);
    // Toggle on: the loops are cancelled and the controls disable.
    toggle.click();
    expect(loop.disabled).toBe(true);
    for (const button of plays) expect(button.disabled).toBe(true);
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(false);
    expect(
      animateCalls.every((c) => c.anim.calls.includes("cancel")),
    ).toBe(true);
    // Auto-play never overrides reduced motion (#100): a slider
    // release and an easing tap update the shown code but replay
    // nothing while the toggle is on.
    setPanelSlider("duration", "2000");
    releasePanelSlider("duration");
    panelButton('[data-panel-easing="linear"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(loopCalls);
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(2000);
      expect(cardShownConfig(card)?.easing).toBe("linear");
    }
    // Toggle off again: Loop is still on, so the loops resume.
    toggle.click();
    expect(loop.disabled).toBe(false);
    for (const button of plays) expect(button.disabled).toBe(false);
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expect(animateCalls.length).toBe(loopCalls + GALLERY_RUN_CALLS);
    expect(
      animateCalls.slice(loopCalls).every((c) => c.options.iterations === Infinity),
    ).toBe(true);
  });

  it("the spec and styles pin the panel layout, Loop, and the mobile chrome", () => {
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain("Loop owns repetition");
    expect(demoSpec).toContain("fixed 40 ms cascade");
    // #100: auto-play on every change, sliders on release, explicitly
    // reversing the #91 sliders-never-replay rule.
    expect(demoSpec).toContain("Auto-play on every change (#100)");
    expect(demoSpec).toContain("sliders never replay");
    expect(demoSpec).toContain("replay on **release**");
    expect(demoSpec).not.toContain("**No replay on drag.**");
    expect(demoSpec).toContain("bottom sheet");
    expect(demoSpec).toContain("~320 px");
    expect(demoSpec).toContain("top: 80px");
    expect(demoSpec).toContain("1100 px");
    expect(demoSpec).toContain("At-rest identity");
    const css = readFileSync(
      join(process.cwd(), "demo", "src", "styles.css"),
      "utf8",
    );
    expect(css).toContain(
      ".gallery-layout { display: grid; grid-template-columns: minmax(0, 1fr);",
    );
    expect(css).toContain("grid-template-columns: 320px minmax(0, 1fr);");
    expect(css).toContain("top: 80px;");
    expect(css).toContain(".gallery-bar { position: fixed;");
    expect(css).toContain("max-height: 60vh;");
    expect(css).toContain("padding-bottom: calc(var(--dm-space) * 9.5);");
    const html = readFileSync(
      join(process.cwd(), "demo", "index.html"),
      "utf8",
    );
    expect(html).toContain("not every control applies to every tile");
  });
});

// --- Gallery copy honesty (issue #119) ------------------------------------
//
// The intro copy states per-control coverage; the counts are derived
// here from the same tile data the runtime reads (cardRecords /
// usesDistance / natural), so copy and applicability cannot drift
// apart silently. Mode flip swaps the standard 600/400 defaults only
// while no panel duration is set.

describe("gallery copy honesty (issue #119)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function allCards(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
  }
  function panelButton(selector: string): HTMLButtonElement {
    return document.querySelector(
      `[data-gallery-panel] ${selector}`,
    ) as HTMLButtonElement;
  }
  function setPanelSlider(key: string, value: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    const stops =
      PANEL_SLIDER_STOPS[key as keyof typeof PANEL_SLIDER_STOPS];
    slider.value = String(stops.indexOf(Number(value)));
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }

  it("intro copy counts match derived tile applicability, no overclaim", () => {
    const html = readFileSync(
      join(process.cwd(), "demo", "index.html"),
      "utf8",
    );
    expect(html).not.toContain("drive every sample");
    expect(html).not.toContain("each usable in both directions");
    const cards = cardRecords(PRESETS);
    const derived = {
      total: cards.length,
      mode: cards.filter(
        (c) => c.natural === "in" || c.natural === "out",
      ).length,
      direction: cards.filter((c) => c.direction).length,
      leftRightOnly: cards.filter(
        (c) =>
          c.direction &&
          c.direction.map.up === null &&
          c.direction.map.down === null,
      ).length,
      distance: cards.filter((c) => usesDistance(c)).length,
      gap: cards.filter((c) => c.defaults.gap !== undefined).length,
    };
    // Sanity: the derived picture itself (recount after #115/#116/#121).
    expect(derived).toEqual({
      total: 23,
      mode: 13,
      direction: 8,
      leftRightOnly: 3,
      distance: 7,
      gap: 1,
    });
    const claim = html.match(
      /Duration, Delay, Easing, and Loop apply to all (\d+); Mode \(Enter\/Exit\) to (\d+); Direction to (\d+) \(three of those Left\/Right only\); Distance to (\d+); Stagger gap to (\d+) \(Assemble\)/,
    );
    expect(claim).not.toBeNull();
    expect(claim?.slice(1).map(Number)).toEqual([
      derived.total,
      derived.mode,
      derived.direction,
      derived.distance,
      derived.gap,
    ]);
    expect(derived.leftRightOnly).toBe(3);
    expect(html).toContain("not every control applies to every tile");
    expect(html).toContain("source of truth");
    // The all-23 claim is behavioural, not just copy: duration,
    // delay, and easing land on every tile.
    mountGallery();
    setPanelSlider("duration", "2000");
    setPanelSlider("delay", "500");
    panelButton('[data-panel-easing="linear"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(2000);
      expect(cardShownConfig(card)?.delay).toBe(500);
      expect(cardShownConfig(card)?.easing).toBe("linear");
    }
  });

  it("coverflow scene discloses the gallery panel does not drive it", () => {
    const html = readFileSync(
      join(process.cwd(), "demo", "index.html"),
      "utf8",
    );
    const scene = html.slice(html.indexOf('id="scene-coverflow"'));
    expect(scene).toContain(
      "The gallery panel doesn&rsquo;t drive this scene — the host owns the input (Previous/Next, click, arrow keys).",
    );
  });

  it("mode flip keeps the applied panel duration 4000 on every tile (#134)", () => {
    mountGallery();
    const byPreset = (name: string) =>
      document.querySelector(
        `.gallery-card[data-preset="${name}"]`,
      ) as HTMLElement;
    const initial = new Map(
      allCards().map((c) => [c, cardShownConfig(c)?.duration]),
    );
    const expectMatrix = (mode: "in" | "out") => {
      for (const card of allCards()) {
        const natural = card.dataset.natural ?? "none";
        const shown = cardShownConfig(card);
        // The panel duration is always set (#134 applied default),
        // so no flip swaps it — neutral, draw-in, and directional
        // tiles alike stay at 4000 (#119's panel-set rule).
        expect(shown?.duration).toBe(4000);
        expect(shown?.duration).toBe(initial.get(card));
        if (natural !== "in" && natural !== "out") {
          expect(shown?.mode).toBeUndefined();
        } else {
          expect(shown?.mode).toBe(mode === natural ? undefined : mode);
        }
      }
    };
    const before = animateCalls.length;
    panelButton('[data-panel-mode="out"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expectMatrix("out");
    // Code == run: the flipped fade actually runs at 4000 ms.
    const fadeRun = animateCalls
      .slice(before)
      .find((c) => c.target === sampleElement(byPreset("fade")));
    expect(fadeRun?.options.duration).toBe(4000);
    // Idempotent: Exit again changes nothing.
    panelButton('[data-panel-mode="out"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expectMatrix("out");
    panelButton('[data-panel-mode="in"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expectMatrix("in");
    panelButton('[data-panel-mode="in"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    expectMatrix("in");
  });

  it("panel-set duration is never swapped by a mode flip", () => {
    mountGallery();
    setPanelSlider("duration", "2000");
    panelButton('[data-panel-mode="out"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(2000);
    }
    panelButton('[data-panel-mode="in"]').click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(2000);
    }
  });
});

// --- Six-stop sliders (issue #97) -----------------------------------------
//
// Every panel slider snaps to one of six reviewed stops. The input's
// value is the stop index; the shared state, readout, aria-valuetext,
// and shown code carry the stop's ms/px value. Duration reads in
// milliseconds throughout — tick labels and readouts, never seconds.

describe("six-stop sliders (issue #97)", () => {
  const EXPECTED_STOPS = {
    duration: [250, 500, 1000, 2000, 4000, 8000],
    distance: [10, 25, 50, 75, 100, 200],
    gap: [0, 40, 80, 160, 320, 400],
    delay: [0, 125, 250, 500, 1000, 2000],
  } as const;
  const EXPECTED_DEFAULT = {
    duration: "4000 ms",
    distance: "100 px",
    gap: "320 ms",
    delay: "0 ms",
  } as const;

  function slider(key: string): HTMLInputElement {
    return document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
  }

  function setStopIndex(key: string, index: number): void {
    const input = slider(key);
    input.value = String(index);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  it("pins the exact stop ladders, default indexes, tick labels, and readouts", () => {
    expect(PANEL_SLIDER_STOPS).toEqual(EXPECTED_STOPS);
    expect(PANEL_DEFAULTS).toEqual({
      duration: 4000,
      distance: 100,
      gap: 320,
    });
    expect(PANEL_SLIDER_DEFAULT_INDEX).toEqual({
      duration: 4,
      distance: 4,
      gap: 4,
      delay: 0,
    });
    const host = document.createElement("div");
    host.innerHTML = renderPanel();
    for (const [key, stops] of Object.entries(EXPECTED_STOPS)) {
      const input = host.querySelector(
        `[data-panel-control="${key}"]`,
      ) as HTMLInputElement;
      expect([input.min, input.max, input.step]).toEqual(["0", "5", "1"]);
      expect(input.value).toBe(
        String(
          PANEL_SLIDER_DEFAULT_INDEX[
            key as keyof typeof PANEL_SLIDER_DEFAULT_INDEX
          ],
        ),
      );
      expect(input.dataset.panelStops).toBe(stops.join(","));
      expect(input.getAttribute("aria-valuetext")).toBe(
        EXPECTED_DEFAULT[key as keyof typeof EXPECTED_DEFAULT],
      );
      expect(
        host.querySelector(`[data-panel-value="${key}"]`)?.textContent,
      ).toBe(EXPECTED_DEFAULT[key as keyof typeof EXPECTED_DEFAULT]);
      const ticks = Array.from(
        input
          .closest(".control-slider")
          ?.querySelectorAll(".control-ticks span") ?? [],
      ).map((span) => span.textContent);
      expect(ticks).toEqual(stops.map(String));
    }
    // Duration tick labels are milliseconds, never seconds.
    expect(host.innerHTML).not.toContain("0.25s");
    expect(host.innerHTML).not.toContain(">8s<");
  });

  it("maps every stop index to its value in the readout, aria-valuetext, and shown code", () => {
    mountGallery();
    const cards = Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
    const assemble = document.querySelector(
      '.gallery-card[data-preset="assemble"]',
    ) as HTMLElement;
    for (const [key, stops] of Object.entries(EXPECTED_STOPS)) {
      stops.forEach((stop, index) => {
        setStopIndex(key, index);
        const readout =
          key === "distance" ? `${stop} px` : `${stop} ms`;
        expect(
          document.querySelector(`[data-panel-value="${key}"]`)
            ?.textContent,
        ).toBe(readout);
        expect(slider(key).getAttribute("aria-valuetext")).toBe(readout);
        for (const card of cards) {
          const config = cardShownConfig(card);
          if (key === "duration") {
            expect(config?.duration).toBe(stop);
          } else if (key === "distance") {
            if (card.dataset.usesDistance === "true") {
              expect(config?.distance).toBe(stop);
            } else {
              expect(config?.distance).toBeUndefined();
            }
          } else if (key === "delay") {
            if (stop === 0) expect(config?.delay).toBeUndefined();
            else expect(config?.delay).toBe(stop);
          }
        }
        if (key === "gap") {
          expect(cardShownConfig(assemble)?.gap).toBe(stop);
        }
      });
    }
  });

  it("keyboard arrows move one stop by construction: an index range with step 1", () => {
    mountGallery();
    for (const key of Object.keys(EXPECTED_STOPS)) {
      const input = slider(key);
      // Native range keyboard behaviour steps by `step`: one arrow
      // press moves the index by exactly one stop (verified with
      // real key presses in Chromium acceptance).
      expect([input.min, input.max, input.step]).toEqual(["0", "5", "1"]);
    }
    // One step right from the default duration index selects the
    // next stop, 8000 ms.
    const duration = slider("duration");
    setStopIndex("duration", Number(duration.value) + 1);
    expect(duration.value).toBe("5");
    expect(
      document.querySelector('[data-panel-value="duration"]')?.textContent,
    ).toBe("8000 ms");
  });

  it("Ken Burns starts at the applied panel duration, scale override kept (#134)", () => {
    mountGallery();
    const kenBurns = document.querySelector(
      '.gallery-card[data-preset="ken-burns"]',
    ) as HTMLElement;
    expect(slider("duration").value).toBe("4");
    expect(
      document.querySelector('[data-panel-value="duration"]')?.textContent,
    ).toBe("4000 ms");
    expect(cardShownConfig(kenBurns)?.duration).toBe(4000);
    expect(cardShownConfig(kenBurns)?.scale).toBe(1.3);
    setStopIndex("duration", 2);
    expect(cardShownConfig(kenBurns)?.duration).toBe(1000);
  });

  it("the demo spec locks the stop tables and millisecond duration", () => {
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain(
      "Duration stops: **250, 500, 1000, 2000, 4000, 8000 ms**",
    );
    expect(demoSpec).toContain(
      "Distance stops: **10, 25, 50, 75, 100, 200 px**",
    );
    expect(demoSpec).toContain(
      "Stagger gap stops: **0, 40, 80, 160, 320, 400 ms**",
    );
    expect(demoSpec).toContain(
      "Delay stops: **0, 125, 250, 500, 1000, 2000 ms**",
    );
    expect(demoSpec).toContain("never seconds");
    expect(demoSpec).toContain("Tick labels under each slider");
  });
});

// --- Gallery defaults + violet bottom bar (issue #134) --------------------
//
// Duration 4000 ms, distance 100 px, stagger gap 320 ms are APPLIED
// on load — shared state, slider positions, readouts, and shown
// configs agree before any control moves. The mobile bottom bar
// carries the accent token (the sample square's light violet) with
// accent-ink foreground.

describe("gallery defaults + violet bottom bar (issue #134)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function slider(key: string): HTMLInputElement {
    return document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
  }

  function setStop(key: string, value: string): void {
    const input = slider(key);
    const stops = (input.dataset.panelStops ?? "").split(",");
    input.value = String(stops.indexOf(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  it("applies duration/distance/gap on load: state, sliders, readout, shown configs", () => {
    mountGallery();
    const cards = Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
    expect(cards).toHaveLength(23);
    // Duration on every tile; distance on exactly the 7 that use it;
    // gap only on assemble. Delay/easing/mode stay unset.
    expect(
      cards.filter((c) => cardShownConfig(c)?.duration === 4000),
    ).toHaveLength(23);
    expect(
      cards.filter((c) => cardShownConfig(c)?.distance === 100),
    ).toHaveLength(7);
    expect(
      cards.filter((c) => c.dataset.usesDistance === "true"),
    ).toHaveLength(7);
    for (const card of cards) {
      const config = cardShownConfig(card);
      if (card.dataset.usesDistance !== "true") {
        expect(config?.distance).toBeUndefined();
      }
      if (card.dataset.preset === "assemble") {
        expect(config?.gap).toBe(320);
      } else {
        expect(config?.gap).toBeUndefined();
      }
      expect(config?.delay).toBeUndefined();
      expect(config?.mode).toBeUndefined();
      expect(validate(config).valid).toBe(true);
    }
    // Sliders and readouts agree with the applied values.
    expect(slider("duration").value).toBe("4");
    expect(slider("distance").value).toBe("4");
    expect(slider("gap").value).toBe("4");
    expect(slider("delay").value).toBe("0");
    expect(
      document.querySelector('[data-panel-value="duration"]')?.textContent,
    ).toBe("4000 ms");
    expect(
      document.querySelector('[data-panel-value="distance"]')?.textContent,
    ).toBe("100 px");
    expect(
      document.querySelector('[data-panel-value="gap"]')?.textContent,
    ).toBe("320 ms");
    expect(document.querySelector("[data-bar-readout]")?.textContent).toBe(
      "4000 ms",
    );
  });

  it("Play runs the applied defaults: 4000 ms everywhere, assemble children at 0/320/640", () => {
    mountGallery();
    const before = animateCalls.length;
    (
      document.querySelector("[data-panel-play]") as HTMLButtonElement
    ).click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const runs = animateCalls.slice(before);
    expect(runs).toHaveLength(GALLERY_RUN_CALLS);
    expect(runs.every((c) => c.options.duration === 4000)).toBe(true);
    const assemble = document.querySelector(
      '.gallery-card[data-preset="assemble"]',
    ) as HTMLElement;
    const children = Array.from(
      assemble.querySelectorAll(".assemble-sample span"),
    );
    expect(children).toHaveLength(3);
    expect(
      children.map(
        (child) => runs.find((c) => c.target === child)?.options.delay,
      ),
    ).toEqual([0, 320, 640]);
  });

  it("returning a slider to its default keeps the key — it is the state", () => {
    mountGallery();
    setStop("duration", "2000");
    setStop("distance", "25");
    setStop("gap", "80");
    setStop("duration", "4000");
    setStop("distance", "100");
    setStop("gap", "320");
    const fadeUp = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const assemble = document.querySelector(
      '.gallery-card[data-preset="assemble"]',
    ) as HTMLElement;
    expect(cardShownConfig(fadeUp)?.duration).toBe(4000);
    expect(cardShownConfig(fadeUp)?.distance).toBe(100);
    expect(cardShownConfig(assemble)?.gap).toBe(320);
    expect(document.querySelector("[data-bar-readout]")?.textContent).toBe(
      "4000 ms",
    );
  });

  it("bottom bar uses the sample-square accent token with accent-ink foreground; desktop hides it", () => {
    const css = readFileSync(
      join(process.cwd(), "demo", "src", "styles.css"),
      "utf8",
    );
    // Same token as the sample square — computed equality in both
    // themes is verified in Chromium (jsdom does not resolve vars).
    expect(css).toContain(
      ".gallery-card .sample-square { width: 64px; height: 64px; background: var(--dm-accent); border-radius: 8px; }",
    );
    expect(css).toContain("background: var(--dm-accent); color: var(--dm-accent-ink);");
    expect(css).toContain(
      ".gallery-bar .bar-readout { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.875rem; color: var(--dm-accent-ink);",
    );
    expect(css).toContain(
      ".gallery-bar button { min-height: 44px; background: transparent; color: var(--dm-accent-ink); border-color: var(--dm-accent-ink); }",
    );
    expect(css).toContain(
      ".gallery-sheet, .gallery-scrim, .gallery-bar, .gallery-bar.is-visible { display: none; }",
    );
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain("defaults are applied on load (#134)");
    expect(demoSpec).toContain("same light violet as the sample square");
  });
});

// --- Playground (§3.4, §6.2) ----------------------------------------------

describe("playground", () => {
  function mountPlayground(): {
    editor: HTMLTextAreaElement;
    error: HTMLElement;
    preview: HTMLElement;
  } {
    document.body.innerHTML = `
      <textarea id="pg-editor">{ "preset": "fade-up", "duration": 600, "distance": 32 }</textarea>
      <button type="button" id="pg-run">Run</button>
      <button type="button" id="pg-reset">Reset preview</button>
      <button type="button" id="pg-copy-json">Copy JSON</button>
      <button type="button" id="pg-copy-attrs">Copy attributes</button>
      <p id="pg-error" role="alert" hidden></p>
      <p id="pg-custom-note" hidden></p>
      <div id="pg-preview"><p>Preview headline</p></div>`;
    wirePlayground();
    return {
      editor: document.querySelector("#pg-editor") as HTMLTextAreaElement,
      error: document.querySelector("#pg-error") as HTMLElement,
      preview: document.querySelector("#pg-preview") as HTMLElement,
    };
  }

  it("a valid config runs on the preview", () => {
    const { editor, error } = mountPlayground();
    const before = animateCalls.length;
    (document.querySelector("#pg-run") as HTMLButtonElement).click();
    expect(error.hidden).toBe(true);
    expect(animateCalls.length).toBe(before + 1);
    expect(animateCalls.at(-1)?.target).toBe(
      document.querySelector("#pg-preview"),
    );
    expect(editor.value).toContain("fade-up");
  });

  it("invalid JSON renders an error and the preview does not move", () => {
    const { editor, error } = mountPlayground();
    editor.value = "{ not json";
    const before = animateCalls.length;
    (document.querySelector("#pg-run") as HTMLButtonElement).click();
    expect(error.hidden).toBe(false);
    expect(error.textContent).toMatch(/Invalid JSON/);
    expect(animateCalls.length).toBe(before);
  });

  it("an invalid config renders the §3.4 error string with field and fix", () => {
    const { editor, error } = mountPlayground();
    editor.value = '{ "preset": "fade-up", "duration": -5 }';
    (document.querySelector("#pg-run") as HTMLButtonElement).click();
    expect(error.hidden).toBe(false);
    expect(error.textContent).toMatch(/AniminError: duration: /);
    expect(error.textContent).toMatch(/Use duration: /);
    const parsed = parseEditor(editor.value);
    expect("error" in parsed).toBe(true);
  });

  it("the sequence-string card is declared in one attribute and parses (§10.4)", () => {
    const html = readFileSync(
      join(process.cwd(), "demo", "index.html"),
      "utf8",
    );
    const match = html.match(
      /id="pg-sequence" data-animin="([^"]+)" data-animin-trigger="in-view"/,
    );
    expect(match).not.toBeNull();
    const parsed = parseSequenceString(match![1]);
    expect(parsed.error).toBeUndefined();
    expect(validate(parsed.config!)).toEqual({ valid: true, errors: [] });
    // The shown string beside the card is the string that runs.
    expect(html).toContain(`data-animin="${match![1]}"`);
  });

  it("Reset cancels the running animation", () => {
    mountPlayground();
    (document.querySelector("#pg-run") as HTMLButtonElement).click();
    const anim = animateCalls.at(-1);
    expect(anim).toBeDefined();
    (document.querySelector("#pg-reset") as HTMLButtonElement).click();
    expect(anim?.anim.calls).toContain("cancel");
  });
});

// --- Copy-attributes generator (§10.2) ------------------------------------

describe("configToAttributes", () => {
  it("maps a preset config field-for-field", () => {
    expect(
      configToAttributes({
        preset: "fade-up",
        duration: 600,
        distance: 32,
      }),
    ).toBe(
      'data-animin="fade-up" data-animin-duration="600" data-animin-distance="32"',
    );
  });

  it("folds trigger params and maps kebab-case fields", () => {
    expect(
      configToAttributes({
        preset: "fade-up",
        trigger: { type: "in-view", threshold: 0.2, once: true },
        reducedMotion: "instant",
        origin: "top left",
      }),
    ).toBe(
      'data-animin="fade-up" data-animin-reduced-motion="instant" data-animin-origin="top left" ' +
        'data-animin-trigger="in-view" data-animin-threshold="0.2" data-animin-once="true"',
    );
  });

  it("custom effects spell as data-animin=custom with JSON effects", () => {
    const attrs = configToAttributes({
      effects: [{ name: "translate", from: { y: 0 }, to: { y: -2 } }],
      duration: 200,
    });
    expect(attrs).toContain('data-animin="custom"');
    expect(attrs).toContain("data-animin-effects='");
    expect(attrs).toContain("translate");
  });

  it("round-trips through parseAttributes to the same config", () => {
    const config = {
      preset: "fade-up",
      duration: 600,
      distance: 32,
      trigger: { type: "in-view", threshold: 0.2, once: true },
    };
    const attrs = configToAttributes(config);
    const el = document.createElement("div");
    for (const part of attrs.match(/data-animin[^=]*="[^"]*"|data-animin[^=]*='[^']*'/g) ?? []) {
      const eq = part.indexOf("=");
      const name = part.slice(0, eq);
      const value = part.slice(eq + 2, -1);
      el.setAttribute(name, value);
    }
    const parsed = parseAttributes(el);
    expect(parsed.errors).toEqual([]);
    expect(parsed.config).toEqual(config);
  });
});

// --- Scene configs validate (§4) ------------------------------------------

describe("scene timelines", () => {
  it("every exported timeline validates", () => {
    for (const timeline of [
      HERO_TIMELINE,
      SCENE_A_TIMELINE,
      CM_TIMELINE,
      EXPLAINER60_TIMELINE,
      ...Object.values(DECK_TIMELINES),
    ]) {
      const check = validate(timeline);
      expect(check.errors).toEqual([]);
      expect(check.valid).toBe(true);
    }
  });

  it("every UI config validates", () => {
    for (const config of Object.values(UI_CONFIGS)) {
      expect(validate(config).valid).toBe(true);
    }
  });

  it("every caption fade-out carries fill: forwards (#61)", () => {
    // The fill is load-bearing (demo spec §4.3): a fade-out with the
    // default `both` fill applies its from-state (opacity 1)
    // backwards during its delay and wins the composite, so captions
    // yet to fade out read visible before their turn.
    for (const timeline of [CM_TIMELINE, EXPLAINER60_TIMELINE]) {
      const fadeOuts = timeline.steps.filter(
        (s) => (s.config as AnimationConfig).preset === "fade-out",
      );
      expect(fadeOuts.length).toBeGreaterThan(0);
      expect(
        fadeOuts.every(
          (s) => (s.config as AnimationConfig).fill === "forwards",
        ),
      ).toBe(true);
    }
  });

  it("the CM starting frame is grid + labels + caption 1 (#61)", () => {
    // The wire function finishes the first 12 animations in schedule
    // order; this pins what those 12 are, so reordering the timeline
    // fails here instead of silently finishing the wrong animations.
    const grid = CM_TIMELINE.steps[0].config as SequenceConfig;
    expect(grid.steps).toHaveLength(3);
    const labels = CM_TIMELINE.steps[1].config as SequenceConfig;
    expect(labels.steps).toHaveLength(8);
    expect(CM_TIMELINE.steps[2].target).toBe("#cm-cap-1");
  });

  it("chapter 5 fades caption 5 out before the payoff (#61)", () => {
    const cap5Up = EXPLAINER60_TIMELINE.steps.findIndex(
      (s) =>
        s.target === "#e60-cap-5" &&
        (s.config as AnimationConfig).preset === "fade-up",
    );
    const cap5Out = EXPLAINER60_TIMELINE.steps[cap5Up + 1];
    expect(cap5Out.target).toBe("#e60-cap-5");
    expect((cap5Out.config as AnimationConfig).preset).toBe("fade-out");
    expect((cap5Out.config as AnimationConfig).fill).toBe("forwards");
    // The badge delay drops 5,900 → 5,500 ms so the total stays
    // exactly 60,000 ms with the added 400 ms fade-out.
    const badge = EXPLAINER60_TIMELINE.steps.find(
      (s) => s.target === "#e60-badge",
    );
    expect((badge?.config as AnimationConfig).delay).toBe(5500);
  });

  it("chapter 4's assemble split keeps the same stagger slots (#61)", () => {
    const ch4 = EXPLAINER60_TIMELINE.steps.find((s) => s.at === 40000);
    const nested = ch4?.config as SequenceConfig;
    expect(nested.mode).toBe("parallel");
    expect(nested.steps).toHaveLength(2);
    // The five already-shown children fade up with fill: forwards
    // (stagger 80, offsets 0–320); the dots keep the default fill at
    // offset 400. Same slots, same 1,000 ms total.
    const shown = nested.steps[0].config as SequenceConfig;
    expect(shown.mode).toBe("parallel");
    expect(shown.stagger).toEqual({ gap: 80 });
    expect(shown.steps.map((s) => s.target)).toEqual([
      "#e60-config",
      "#e60-compiler-labels",
      "#e60-arrow",
      "#e60-arrow-2",
      "#e60-browser",
    ]);
    expect(
      shown.steps.every(
        (s) => (s.config as AnimationConfig).fill === "forwards",
      ),
    ).toBe(true);
    expect(nested.steps[1].target).toBe("#e60-dots");
    expect(nested.steps[1].at).toBe(400);
    expect((nested.steps[1].config as AnimationConfig).fill).toBeUndefined();
  });

  it("hero totals are computed, never declared", () => {
    expect(totalDuration(HERO_TIMELINE)).toBe(4570);
    expect(totalDuration(SCENE_A_TIMELINE)).toBe(10250);
    // 10,200, not 9,640: the labels step is the assemble expansion
    // (7 × 80 + 600 = 1,160 ms); totalDuration() counts a bare assemble
    // step as 600 ms because it cannot see the children.
    expect(totalDuration(CM_TIMELINE)).toBe(10200);
  });
});

// --- Explainer player math (§4.5, §6.3) -----------------------------------

describe("explainer player math", () => {
  it("the 60-second timeline totals exactly 60,000 ms", () => {
    expect(totalDuration(EXPLAINER60_TIMELINE)).toBe(60000);
  });

  it("every explainer step carries an explicit duration", () => {
    expect(everyStepHasDuration(EXPLAINER60_TIMELINE.steps)).toBe(true);
  });

  it("chapter boundaries are the spec's at offsets", () => {
    expect(EXPLAINER60_CHAPTERS.map((c) => c.at)).toEqual([
      0, 10000, 25000, 40000, 52000,
    ]);
    expect(EXPLAINER60_CHAPTERS.map((c) => c.name)).toEqual([
      "The config",
      "The compiler",
      "The browser moves",
      "The diagram builds",
      "The payoff",
    ]);
  });

  // Degraded totals live in test/demo-timing.test.ts now: the
  // composition totalDuration(degraded(timeline, mode)) pins the
  // same 57,500 / 58,500 / 60,000 ms through the timing module.

  it("formatTime renders mm:ss", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(59999)).toBe("0:59");
    expect(formatTime(60000)).toBe("1:00");
  });
});

// --- Deck wiring (§4.2) ---------------------------------------------------

describe("deck", () => {
  function mountDeck(): void {
    document.body.innerHTML = `
      <div id="deck" tabindex="0">
        <p><span id="deck-indicator">1 / 3</span></p>
        <div id="deck-s1"><p class="eyebrow">e</p><p class="headline">h</p><p class="subcopy">s</p></div>
        <div id="deck-s2" hidden><div class="panel">a</div><div class="panel">b</div><div class="panel">c</div></div>
        <div id="deck-s3" hidden><p class="bignum">20 kB</p><p class="headline">h</p><p class="subcopy">s</p></div>
        <p><button type="button" id="deck-prev">Previous</button>
        <button type="button" id="deck-next">Next</button></p>
      </div>
      <button type="button" id="deck-replay">Replay</button>
      <pre><code id="deck-config"></code></pre>`;
    wireDeck();
  }

  it("screen 1 plays on load; Next advances and replays the entrance", () => {
    mountDeck();
    expect(
      (document.querySelector("#deck-s1") as HTMLElement).hidden,
    ).toBe(false);
    // All three screen timelines are built at wiring (3 + 3 + 5 calls);
    // showScreen only plays/cancels the already-built animations.
    expect(animateCalls).toHaveLength(11);
    const panelCalls = animateCalls.filter((c) =>
      (c.target as Element).classList.contains("panel"),
    );
    expect(panelCalls).toHaveLength(3);
    (document.querySelector("#deck-next") as HTMLButtonElement).click();
    expect(document.querySelector("#deck-indicator")?.textContent).toBe("2 / 3");
    expect(
      (document.querySelector("#deck-s2") as HTMLElement).hidden,
    ).toBe(false);
    expect(
      (document.querySelector("#deck-s1") as HTMLElement).hidden,
    ).toBe(true);
    // Screen 2's panels play on advance.
    expect(panelCalls.every((c) => c.anim.calls.includes("play"))).toBe(true);
    (document.querySelector("#deck-prev") as HTMLButtonElement).click();
    expect(document.querySelector("#deck-indicator")?.textContent).toBe("1 / 3");
  });

  it("Replay restarts the deck from screen 1", () => {
    mountDeck();
    (document.querySelector("#deck-next") as HTMLButtonElement).click();
    (document.querySelector("#deck-next") as HTMLButtonElement).click();
    expect(document.querySelector("#deck-indicator")?.textContent).toBe("3 / 3");
    (document.querySelector("#deck-replay") as HTMLButtonElement).click();
    expect(document.querySelector("#deck-indicator")?.textContent).toBe("1 / 3");
  });
});

// --- Confusion Matrix wiring (§4.3) ---------------------------------------

describe("confusion matrix", () => {
  function mountCm(): void {
    document.body.innerHTML = `
      <svg id="cm" viewBox="0 0 480 360">
        <g id="cm-grid"><path d="M90,50 H460" /><path d="M275,50 V320" /><path d="M90,185 H460" /></g>
        <g id="cm-labels">
          <g id="cm-label-col-yes"><text>Predicted: Yes</text></g>
          <g id="cm-label-col-no"><text>Predicted: No</text></g>
          <g id="cm-label-row-yes"><text>Actual: Yes</text></g>
          <g id="cm-label-row-no"><text>Actual: No</text></g>
          <g id="cm-cell-tp"><text>True Positive</text></g>
          <g id="cm-cell-fn"><text>False Negative</text></g>
          <g id="cm-cell-fp"><text>False Positive</text></g>
          <g id="cm-cell-tn"><text>True Negative</text></g>
        </g>
      </svg>
      <p id="cm-cap-1">1</p><p id="cm-cap-2">2</p><p id="cm-cap-3">3</p>
      <p id="cm-cap-4">4</p><p id="cm-cap-5">5</p><p id="cm-cap-6">6</p>
      <button type="button" id="cm-play">Play</button>
      <button type="button" id="cm-pause">Pause</button>
      <button type="button" id="cm-restart">Restart</button>`;
    for (const path of Array.from(document.querySelectorAll("#cm-grid path"))) {
      (path as unknown as { getTotalLength: () => number }).getTotalLength = () => 100;
    }
    wireExplainer();
  }

  it("builds paused; Play starts the draw-in on the grid paths", () => {
    mountCm();
    const built = animateCalls.length;
    expect(built).toBeGreaterThan(0);
    // Paused at build: no play calls yet on the grid animations.
    const gridCalls = animateCalls.filter((c) =>
      (c.target as Element).tagName.toLowerCase() === "path",
    );
    expect(gridCalls).toHaveLength(3);
    expect(gridCalls.every((c) => c.anim.calls.includes("pause"))).toBe(true);
    (document.querySelector("#cm-play") as HTMLButtonElement).click();
    expect(gridCalls.every((c) => c.anim.calls.includes("play"))).toBe(true);
  });

  it("Restart rebuilds and plays from the top", () => {
    mountCm();
    (document.querySelector("#cm-play") as HTMLButtonElement).click();
    const before = animateCalls.length;
    (document.querySelector("#cm-restart") as HTMLButtonElement).click();
    expect(animateCalls.length).toBeGreaterThan(before);
  });

  it("at rest the starting frame is finished: grid + labels + caption 1 (#61)", () => {
    mountCm();
    // The first 12 animations in schedule order (3 grid draw-ins,
    // 8 label fade-ups, caption 1's fade-up) are finished at build,
    // so the stage shows the completed diagram and caption 1 before
    // Play. The 13th (the TP cell pulse) is not.
    expect(animateCalls).toHaveLength(26);
    expect(
      animateCalls
        .slice(0, 12)
        .every((c) => c.anim.calls.includes("finish")),
    ).toBe(true);
    expect(animateCalls[12].anim.calls).not.toContain("finish");
    expect(animateCalls[12].target.id).toBe("cm-cell-tp");
  });

  it("Play after a pause resumes — finished grid steps do not replay (#66)", () => {
    mountCm();
    const plays = (i: number) =>
      animateCalls[i].anim.calls.filter((c) => c === "play").length;
    const gridCalls = animateCalls.filter((c) =>
      (c.target as Element).tagName.toLowerCase() === "path",
    );
    expect(gridCalls).toHaveLength(3);
    // First Play is on a fresh timeline: restart() replays the
    // starting frame from the top.
    (document.querySelector("#cm-play") as HTMLButtonElement).click();
    expect(gridCalls.every((c) => c.anim.calls.includes("play"))).toBe(true);
    expect(gridCalls.every((c) => c.anim.playState === "running")).toBe(true);
    // A grid step finishes mid-run; Pause, then Play resumes.
    gridCalls[0].anim.finish();
    (document.querySelector("#cm-pause") as HTMLButtonElement).click();
    // Pause holds the finished step at its end (currentTime 1200) and
    // flips its playState to "paused" (platform rule) — only
    // currentTime tells it apart from the in-flight steps.
    expect(gridCalls[0].anim.currentTime).toBe(1200);
    const before = gridCalls[0].anim.calls.filter((c) => c === "play").length;
    (document.querySelector("#cm-play") as HTMLButtonElement).click();
    expect(gridCalls[0].anim.calls.filter((c) => c === "play").length).toBe(
      before,
    );
    expect(gridCalls[0].anim.currentTime).toBe(1200);
    expect(gridCalls[0].anim.playState).toBe("paused");
    // The in-flight steps resume instead.
    expect(plays(12)).toBe(2);
    expect(animateCalls[12].anim.playState).toBe("running");
  });
});

// --- Story equivalence (§10.1) --------------------------------------------

describe("story attribute equivalence", () => {
  it("attribute markup and the same config as JSON compile identically", () => {
    document.body.innerHTML = `
      <figure>
        <img src="https://picsum.photos/id/1015/1200/675" alt="River at dawn"
             data-animin="ken-burns" data-animin-duration="5000" data-animin-scale="1.3"
             data-animin-trigger="in-view" data-animin-once="true">
        <figcaption data-animin="fade-up" data-animin-trigger="in-view">cap</figcaption>
      </figure>`;
    // The ken-burns sits on the <img>, not the <figure> (#73): the
    // chapter card clips the drift, so the caption never scales.
    const img = document.querySelector("img") as HTMLElement;
    const parsed = parseAttributes(img);
    expect(parsed.errors).toEqual([]);
    const fromAttrs = compile(parsed.config, resolvePreset);
    const fromJson = compile(
      {
        preset: "ken-burns",
        duration: 5000,
        scale: 1.3,
        trigger: { type: "in-view", once: true },
      },
      resolvePreset,
    );
    expect(fromAttrs.name).toBe(fromJson.name);
    expect(fromAttrs.keyframes).toEqual(fromJson.keyframes);
    expect(fromAttrs.timing).toEqual(fromJson.timing);
  });

  it("Replay unwires and re-scans the story scope", () => {
    document.body.innerHTML = `
      <div id="story">
        <figure>
          <img src="https://picsum.photos/id/1015/1200/675" alt="x"
               data-animin="ken-burns" data-animin-duration="5000" data-animin-scale="1.3"
               data-animin-trigger="in-view" data-animin-once="true">
        </figure>
      </div>
      <button type="button" id="story-replay">Replay</button>
      <pre><code id="story-config"></code></pre>`;
    // Without an IntersectionObserver the in-view trigger plays
    // immediately with a warning (§6) — the replay path is what is
    // pinned here, not the trigger.
    vi.stubGlobal("IntersectionObserver", undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    wireStory();
    const img = document.querySelector("img") as HTMLElement;
    img.setAttribute("data-animin-wired", "");
    (document.querySelector("#story-replay") as HTMLButtonElement).click();
    expect(img.hasAttribute("data-animin-wired")).toBe(true);
    warn.mockRestore();
  });
});

// --- UI micro-interactions (§4.6) ------------------------------------------

describe("ui scene", () => {
  function mountUi(): void {
    document.body.innerHTML = `
      <button type="button" class="button primary" id="ui-button">Get started</button>
      <div class="card" id="ui-card" tabindex="0"><p>card</p></div>
      <button type="button" id="ui-toggle" aria-pressed="false"><span class="toggle-track"><span id="ui-knob"></span></span></button>
      <button type="button" id="ui-toast-trigger">Show toast</button>
      <button type="button" id="ui-toast-dismiss" hidden>Dismiss</button>
      <p id="ui-toast" hidden>Saved</p>
      <label><input type="radio" name="ui-interrupt" value="cancel" checked> cancel</label>
      <label><input type="radio" name="ui-interrupt" value="finish"> finish</label>
      <span id="ui-spinner"></span>
      <button type="button" id="motion-toggle" aria-pressed="false">Reduce motion</button>
      <pre><code id="ui-config"></code></pre>`;
    wireUi();
  }

  it("the toggle knob slides and aria-pressed flips", () => {
    mountUi();
    const toggle = document.querySelector("#ui-toggle") as HTMLButtonElement;
    const knob = document.querySelector("#ui-knob") as HTMLElement;
    const knobCalls = animateCalls.filter((c) => c.target === knob);
    expect(knobCalls).toHaveLength(1);
    expect(knobCalls[0].anim.calls).toContain("pause");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(knobCalls[0].anim.calls).toContain("play");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(knobCalls[0].anim.calls).toContain("reverse");
  });

  it("the toast shows on trigger and the spinner spins", () => {
    mountUi();
    const toast = document.querySelector("#ui-toast") as HTMLElement;
    expect(toast.hidden).toBe(true);
    (document.querySelector("#ui-toast-trigger") as HTMLButtonElement).click();
    expect(toast.hidden).toBe(false);
    const spinnerCalls = animateCalls.filter(
      (c) => c.target === document.querySelector("#ui-spinner"),
    );
    expect(spinnerCalls).toHaveLength(1);
    expect(spinnerCalls[0].options.iterations).toBe(Infinity);
  });
});

// --- Coverflow scene (§4.7, #109) -----------------------------------------

describe("coverflow scene", () => {
  function mountCoverflow(): void {
    const cards = Array.from(
      { length: 7 },
      (_, i) => `<button type="button" class="coverflow-card">Card ${i + 1}</button>`,
    ).join("");
    document.body.innerHTML = `
      <div id="coverflow-stage" tabindex="0">${cards}</div>
      <button type="button" id="coverflow-prev">Previous</button>
      <span id="coverflow-readout">4 / 7</span>
      <button type="button" id="coverflow-next">Next</button>
      <pre><code id="coverflow-config"></code></pre>`;
    for (const card of Array.from(
      document.querySelectorAll(".coverflow-card"),
    )) {
      Object.defineProperty(card, "offsetWidth", {
        value: 200,
        configurable: true,
      });
    }
    wireCoverflow();
  }
  const readout = () =>
    document.querySelector("#coverflow-readout")!.textContent;

  it("starts centred at 4 / 7 and shows its config", () => {
    mountCoverflow();
    expect(readout()).toBe("4 / 7");
    expect(animateCalls).toHaveLength(7);
    expect(COVERFLOW_OPTIONS.active).toBe(3);
    expect(document.querySelector("#coverflow-config")!.textContent).toContain(
      '"coverflow"',
    );
  });

  it("Prev/Next, side-card click, and arrow keys move the centre", () => {
    mountCoverflow();
    const next = document.querySelector("#coverflow-next") as HTMLButtonElement;
    const prev = document.querySelector("#coverflow-prev") as HTMLButtonElement;
    next.click();
    expect(readout()).toBe("5 / 7");
    expect(animateCalls).toHaveLength(14);
    prev.click();
    expect(readout()).toBe("4 / 7");
    const cards = document.querySelectorAll(".coverflow-card");
    (cards[0] as HTMLButtonElement).click();
    expect(readout()).toBe("1 / 7");
    expect(prev.disabled).toBe(true);
    const stage = document.querySelector("#coverflow-stage") as HTMLElement;
    stage.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(readout()).toBe("2 / 7");
    stage.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    expect(readout()).toBe("1 / 7");
    (cards[6] as HTMLButtonElement).click();
    expect(readout()).toBe("7 / 7");
    expect(next.disabled).toBe(true);
    // Clicking the centre card is a no-op (no new run).
    const before = animateCalls.length;
    (cards[6] as HTMLButtonElement).click();
    expect(animateCalls).toHaveLength(before);
  });
});

// --- Hero wiring (§3.1) ---------------------------------------------------

describe("hero", () => {
  it("plays on load: eyebrow, words, and the parallel ken-burns", () => {
    document.body.innerHTML = `
      <h1 id="hero-headline"><span class="word">Animin</span><br><span class="word">Mighty</span> <span class="word">Tiny</span> <span class="word">Animation</span> <span class="word">Library</span></h1>
      <p id="hero-eyebrow">V0.1.0</p>
      <p id="hero-subcopy">sub</p><p id="hero-ctas">ctas</p>
      <div id="hero-card"><span id="hero-badge">core</span></div>
      <img id="hero-image" src="https://picsum.photos/id/1015/1200/675" alt="x">
      <button type="button" id="hero-replay">Replay</button>
      <pre><code id="hero-config"></code></pre>
      <article id="scene-hero">
        <p class="eyebrow">e</p><p class="headline"><span class="word">Ship</span> <span class="word">the</span> <span class="word">week.</span><br><span class="word">Not</span> <span class="word">the</span> <span class="word">status</span> <span class="word">meeting.</span></p>
        <p class="subcopy">s</p><p class="ctas">c</p>
        <div class="card"><p class="card-title">This week</p><p class="row">r1</p><p class="row">r2</p><p class="row">r3</p><span class="badge">New</span></div>
        <img class="image" src="https://picsum.photos/id/1031/960/540" alt="x">
      </article>
      <button type="button" id="scene-hero-replay">Replay</button>
      <pre><code id="scene-hero-config"></code></pre>`;
    vi.stubGlobal("IntersectionObserver", undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    wireHero();
    // The load-triggered hero plays at construction; the ken-burns
    // runs in parallel (its own call, not a sequence step).
    const imageCalls = animateCalls.filter(
      (c) => c.target === document.querySelector("#hero-image"),
    );
    expect(imageCalls).toHaveLength(1);
    expect(imageCalls[0].options.duration).toBe(5000);
    // The demo override (#73): the keyframes zoom to 1.3, not the
    // preset default 1.15 — the code the visitor reads says so.
    expect(imageCalls[0].keyframes[1]).toMatchObject({
      transform: "translate(-8px, -6px) scale(1.3)",
    });
    expect(PRESET_NAMES.has("ken-burns")).toBe(true);
    // The shown config lists the parallel ken-burns animation
    // alongside the timeline (demo spec §3.1, #61) — the effect
    // appears in the code the visitor reads.
    const configText =
      document.querySelector("#hero-config")?.textContent ?? "";
    expect(configText).toContain("ken-burns");
    expect(configText).toContain("#hero-image");
    expect(configText).toContain("5000");
    expect(configText).toContain("1.3");
    // The entrance follows the visual order (#77): the headline
    // staggers in first, then the eyebrow below it — in the DOM and
    // in the shown config alike.
    const inOrder = [
      ...document.querySelectorAll("#hero-headline, #hero-eyebrow"),
    ].map((el) => el.id);
    expect(inOrder).toEqual(["hero-headline", "hero-eyebrow"]);
    expect(configText.indexOf("#hero-headline")).toBeLessThan(
      configText.indexOf("#hero-eyebrow"),
    );
    warn.mockRestore();
  });
});

// --- Player wiring (§6.3) -------------------------------------------------

describe("player wiring", () => {
  function mountPlayer(): void {
    document.body.innerHTML = `
      <div id="explainer-player" tabindex="0">
        <button type="button" id="player-play">Play</button>
        <button type="button" id="player-pause">Pause</button>
        <button type="button" id="player-restart">Restart</button>
        <p><span id="player-bar"><span id="player-fill"></span></span><span id="player-time">0:00 / 1:00</span></p>
        <p id="player-chapters"></p>
      </div>
      <svg id="e60" viewBox="0 0 960 420">
        <g id="e60-config"><rect x="40" y="90" width="220" height="150" /></g>
        <g id="e60-compiler-labels"><text>keyframes</text><text>variables</text><text>timing</text></g>
        <path id="e60-arrow" d="M270,165 H340" />
        <path id="e60-arrow-2" d="M560,165 H630" />
        <g id="e60-browser"><rect id="e60-sample" x="740" y="170" width="90" height="40" /></g>
        <g id="e60-dots"><circle cx="60" cy="300" r="8" /></g>
      </svg>
      <p id="e60-cap-1">1</p><p id="e60-cap-2">2</p><p id="e60-cap-3">3</p>
      <p id="e60-cap-4">4</p><p id="e60-cap-5">5</p><p id="e60-payoff">payoff</p>
      <span id="e60-badge">core</span>
      <pre><code id="explainer-config"></code></pre>`;
    for (const path of Array.from(document.querySelectorAll("#e60-arrow, #e60-arrow-2"))) {
      (path as unknown as { getTotalLength: () => number }).getTotalLength = () => 100;
    }
    vi.stubGlobal("requestAnimationFrame", () => 0 as unknown as number);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    wirePlayer();
  }

  it("renders five chapter markers and the initial readout", () => {
    mountPlayer();
    const markers = document.querySelectorAll("#player-chapters button");
    expect(markers).toHaveLength(5);
    expect(document.querySelector("#player-time")?.textContent).toBe("0:00 / 1:00");
  });

  it("at rest the starting frame is finished: Config node + caption 1 (#61)", () => {
    mountPlayer();
    // The first 2 animations in schedule order are finished at build,
    // so the stage shows the Config node and caption 1 before Play.
    // The 3rd (the arrow draw-in) is not.
    expect(
      animateCalls
        .slice(0, 2)
        .every((c) => c.anim.calls.includes("finish")),
    ).toBe(true);
    expect(animateCalls[2].anim.calls).not.toContain("finish");
    expect(animateCalls[2].target.id).toBe("e60-arrow");
  });

  it("seeking to a chapter finishes the prefix and plays the suffix", () => {
    mountPlayer();
    const before = animateCalls.length;
    const markers = document.querySelectorAll("#player-chapters button");
    (markers[2] as HTMLButtonElement).click();
    // The suffix starts at chapter 3: arrow-2 draw-in is among the new
    // calls, and the chapter marker is current.
    const arrow2Calls = animateCalls.filter(
      (c) => c.target === document.querySelector("#e60-arrow-2"),
    );
    expect(arrow2Calls.length).toBeGreaterThan(0);
    expect(animateCalls.length).toBeGreaterThan(before);
    expect(markers[2].getAttribute("aria-current")).toBe("true");
    expect(document.querySelector("#player-time")?.textContent).toMatch(/^0:25 /);
  });

  it("Play after a pause resumes — finished steps do not replay (#66)", () => {
    mountPlayer();
    const plays = (i: number) =>
      animateCalls[i].anim.calls.filter((c) => c === "play").length;
    // First Play is on a fresh timeline: restart() replays the
    // opening (Config node + caption 1) from the top.
    (document.querySelector("#player-play") as HTMLButtonElement).click();
    expect(plays(0)).toBe(1);
    expect(animateCalls[0].anim.playState).toBe("running");
    expect(plays(2)).toBe(1);
    // The Config node finishes mid-run; Pause, then Play resumes.
    animateCalls[0].anim.finish();
    (document.querySelector("#player-pause") as HTMLButtonElement).click();
    // Pause holds the finished step at its end (currentTime 600) and
    // flips its playState to "paused" (platform rule).
    expect(animateCalls[0].anim.currentTime).toBe(600);
    (document.querySelector("#player-play") as HTMLButtonElement).click();
    expect(plays(0)).toBe(1);
    expect(animateCalls[0].anim.currentTime).toBe(600);
    expect(animateCalls[0].anim.playState).toBe("paused");
    // The in-flight arrow draw-in resumes instead.
    expect(plays(2)).toBe(2);
    expect(animateCalls[2].anim.playState).toBe("running");
  });
});

describe("title face (issue #62)", () => {
  const html = readFileSync(join(process.cwd(), "demo", "index.html"), "utf8");
  const css = readFileSync(
    join(process.cwd(), "demo", "src", "styles.css"),
    "utf8",
  );
  const spec = readFileSync(
    join(process.cwd(), "docs", "demo", "spec.md"),
    "utf8",
  );

  it("requests Bricolage Grotesque 600 only — never a variable range", () => {
    expect(html).toContain("family=Bricolage+Grotesque:wght@600");
    expect(html).not.toMatch(/Bricolage\+Grotesque:wght@\d+\.\.\d+/);
    expect(html).not.toContain("Fraunces");
  });

  it("every title rule uses the Bricolage stack with a sans fallback", () => {
    const titleFaces = [...css.matchAll(/font-family: [^;]+;/g)]
      .map((m) => m[0])
      .filter((rule) => rule.includes("Bricolage"));
    // h1/h2/h3, .wordmark, .hero-scene .headline, .deck-screen .headline,
    // .deck-screen .bignum, .preview-headline, #e60 .node-title,
    // .explainer-payoff, .coverflow-card-title — nine rules, no stragglers.
    expect(titleFaces).toHaveLength(9);
    for (const rule of titleFaces) {
      expect(rule).toBe(
        'font-family: "Bricolage Grotesque", system-ui, sans-serif;',
      );
    }
    expect(css).not.toContain("Fraunces");
    expect(css).not.toContain("Georgia");
  });

  it("the demo spec names Bricolage, never Fraunces", () => {
    expect(spec).toContain("Bricolage Grotesque");
    expect(spec).not.toContain("Fraunces");
  });
});

describe("ken-burns demo (issue #73)", () => {
  const html = readFileSync(join(process.cwd(), "demo", "index.html"), "utf8");
  const css = readFileSync(
    join(process.cwd(), "demo", "src", "styles.css"),
    "utf8",
  );
  const demoSpec = readFileSync(
    join(process.cwd(), "docs", "demo", "spec.md"),
    "utf8",
  );
  const libSpec = readFileSync(
    join(process.cwd(), "docs", "prd", "spec.md"),
    "utf8",
  );

  it("the preset default is unchanged: 12 s, scale 1.15", () => {
    const compiled = compile({ preset: "ken-burns" }, resolvePreset);
    expect(compiled.timing.duration).toBe(12000);
    expect(compiled.keyframes[1]).toMatchObject({
      transform: "translate(-8px, -6px) scale(1.15)",
    });
    const kb = PRESETS.find((p) => p.name === "ken-burns");
    expect(kb?.defaults).toMatchObject({ duration: 12000, scale: 1.15 });
  });

  it("the scale param overrides: scale 1.3 compiles to scale(1.3)", () => {
    const compiled = compile(
      { preset: "ken-burns", duration: 5000, scale: 1.3 },
      resolvePreset,
    );
    expect(compiled.timing.duration).toBe(5000);
    expect(compiled.keyframes[1]).toMatchObject({
      transform: "translate(-8px, -6px) scale(1.3)",
    });
  });

  it("ken-burns images are square with height auto — the 675 px attribute must not win", () => {
    // Root cause (#73): the <img> height="675" attribute is a definite
    // height, so aspect-ratio is a no-op and the image renders 675 px
    // tall on every viewport. `height: auto` lets the ratio govern.
    const heroRule =
      /\.hero-image-wrap img, \.hero-scene-image-wrap img \{[^}]+\}/.exec(
        css,
      )?.[0] ?? "";
    expect(heroRule).toContain("aspect-ratio: 1 / 1;");
    expect(heroRule).toContain("height: auto;");
    expect(heroRule).not.toContain("16 / 9");
    const storyRule = /\.story-chapter img \{[^}]+\}/.exec(css)?.[0] ?? "";
    expect(storyRule).toContain("aspect-ratio: 1 / 1;");
    expect(storyRule).toContain("height: auto;");
    expect(storyRule).not.toContain("16 / 9");
  });

  it("the ken-burns runs on the chapter image, clipped by its card — never over the title below", () => {
    // First wiring had the animation on the <figure> itself (#73):
    // at the 1.3× peak the whole card drifted 15 px over the chapter
    // title below (4,614 px² at 360 px — the 32 px grid gap absorbed
    // the 1.15× spill but not the 1.3× one). On the <img>, the card's
    // own overflow clips the drift at the card's border box, so the
    // caption never scales and nothing paints past the card.
    const chapterRule = /\.story-chapter \{[^}]+\}/.exec(css)?.[0] ?? "";
    expect(chapterRule).toContain("overflow: hidden;");
    const frameRule = /\.story-frame \{[^}]+\}/.exec(css)?.[0] ?? "";
    expect(frameRule).toContain("overflow: hidden;");
    const imgs = html.match(/<img[^>]*data-animin="ken-burns"[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(3);
    expect(html).not.toMatch(/<figure[^>]*data-animin="ken-burns"/);
    expect(demoSpec).toContain("sit on the `<img>`, not the `<figure>`");
  });

  it("the gallery card starts at the panel duration with the scale override (#134)", () => {
    const kb = PRESETS.find((p) => p.name === "ken-burns");
    // No `iterations` in the shown config (#91 — Loop owns
    // repetition): the preset still carries it in presets.json, the
    // gallery just does not surface it.
    expect(cardConfig(kb)).toEqual({
      preset: "ken-burns",
      duration: 4000,
      easing: "ease-in-out",
      direction: "alternate",
      scale: 1.3,
    });
    // No other card is touched by the override; every card carries
    // the applied panel defaults where they apply (#134).
    const fadeUp = PRESETS.find((p) => p.name === "fade-up");
    expect(cardConfig(fadeUp).duration).toBe(4000);
    expect(cardConfig(fadeUp).distance).toBe(100);
    expect("scale" in (cardConfig(fadeUp) as Record<string, unknown>)).toBe(
      false,
    );
  });

  it("the demo markup and specs name the new values", () => {
    expect(html).toContain(
      "ken-burns — a fast zoom and pan · 5 s, alternate, looping",
    );
    expect(html.match(/data-animin-scale="1.3"/g)).toHaveLength(3);
    expect(html).not.toContain('data-animin-duration="12000"');
    expect(demoSpec).toContain(
      '{ "preset": "ken-burns", "duration": 5000, "scale": 1.3 }',
    );
    expect(libSpec).toContain('scale `1 → "scale"` (param, default `1.15`)');
  });
});

describe("ken-burns image clip (issue #84)", () => {
  const html = readFileSync(join(process.cwd(), "demo", "index.html"), "utf8");
  const css = readFileSync(
    join(process.cwd(), "demo", "src", "styles.css"),
    "utf8",
  );
  const demoSpec = readFileSync(
    join(process.cwd(), "docs", "demo", "spec.md"),
    "utf8",
  );

  it("every ken-burns image with a caption sits inside a .kb-clip wrapper, with the caption outside it", () => {
    // #84: the figure/card clip only cuts at the figure's bottom edge —
    // BELOW the figcaption, which lives inside the same figure — so at
    // the 1.3× peak the image painted over its own caption (hero
    // 12,716 px² at 360 px; story chapters 8,021–12,379 px²). The clip
    // has to sit on the image's box: a wrapper around just the <img>.
    expect(html.match(/<div class="kb-clip">/g)).toHaveLength(4);
    expect(html).toMatch(
      /<figure class="hero-image-wrap">\s*<div class="kb-clip">\s*<img id="hero-image"/,
    );
    expect(
      html.match(
        /<figure class="story-chapter">\s*<div class="kb-clip">\s*<img[^>]*data-animin="ken-burns"/g,
      ),
    ).toHaveLength(3);
    // The caption closes the wrapper first — it is a sibling of the
    // clip, never inside it (a caption inside the clip would scale
    // with the image and be painted over by it anyway). Pin the exact
    // sequence: wrapper opens, img, wrapper closes, then figcaption.
    expect(
      html.match(
        /<div class="kb-clip">\s*<img[^>]*>\s*<\/div>\s*<figcaption/g,
      ),
    ).toHaveLength(4);
    // Scene A needs no wrapper: its figure holds no caption, so the
    // figure clip already is the image box (measured 0 px²).
    expect(html).not.toMatch(
      /<figure class="hero-scene-image-wrap">\s*<div class="kb-clip">/,
    );
    expect(html).not.toMatch(
      /<figure class="hero-scene-image-wrap">[^<]*<figcaption/,
    );
  });

  it("the .kb-clip rule clips with the same rounded corners", () => {
    const clipRule = /\.kb-clip \{[^}]+\}/.exec(css)?.[0] ?? "";
    expect(clipRule).toContain("overflow: hidden;");
    expect(clipRule).toContain("border-radius: var(--dm-radius-card);");
  });

  it("the demo spec names the image-box clip and its numbers", () => {
    expect(demoSpec).toContain(".kb-clip");
    expect(demoSpec).toContain("12,716 px²");
    expect(demoSpec).toContain("8,021");
    expect(demoSpec).toContain("The clip has to sit on the image's box");
  });
});

describe("gallery track hardening (issue #81)", () => {
  const css = readFileSync(
    join(process.cwd(), "demo", "src", "styles.css"),
    "utf8",
  );
  const demoSpec = readFileSync(
    join(process.cwd(), "docs", "demo", "spec.md"),
    "utf8",
  );

  it("every gallery track is minmax(0, 1fr) — never a bare 1fr", () => {
    // #71's root condition: a bare 1fr track's minimum is the widest
    // item's min-content, so the slider rows floored the single-column
    // track at 331 px in a 312 px container (5 px of headroom), and a
    // "12000 ms" readout pushed it to 339.8 px / scrollWidth 364.
    // minmax(0, 1fr) caps the track at the container at all three
    // breakpoints (1 / 2 / 3 columns).
    const gridRules =
      css.match(/\.gallery-grid \{[^}]+\}/g) ?? [];
    expect(gridRules).toHaveLength(3);
    for (const rule of gridRules) {
      expect(rule).toContain("minmax(0, 1fr)");
      // No bare 1fr survives once the minmax() wrappers are stripped.
      expect(rule.replaceAll("minmax(0, 1fr)", "")).not.toContain("1fr");
    }
    expect(gridRules[0]).toBe(
      ".gallery-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: calc(var(--dm-space) * 2); }",
    );
    expect(gridRules[1]).toContain("repeat(2, minmax(0, 1fr))");
    expect(gridRules[2]).toContain("repeat(3, minmax(0, 1fr))");
  });

  it("the demo spec names the minmax(0, 1fr) gallery rule and its numbers", () => {
    // Spec §5.5 is the no-overflow rule's home; the gallery is the
    // exception to its item-level min-width: 0 rule, so the spec must
    // say so — otherwise the next reader "simplifies" the tracks back
    // to bare 1fr and the overflow returns.
    expect(demoSpec).toContain("minmax(0, 1fr)");
    expect(demoSpec).toContain("331 px in a 312 px container");
    expect(demoSpec).toContain("339.8 px");
    expect(demoSpec).toContain('forced back to "12000 ms"');
  });
});

describe("easing duration (issue #85)", () => {
  const TOGGLE_HTML =
    '<button type="button" id="motion-toggle" aria-pressed="false">Reduce motion</button><p data-motion-note hidden>note</p>';

  /** Wire the header toggle on a fresh button; returns it. The
   *  module-level `reduced` state is reset by the wire itself (apply
   *  runs at wire time from the OS / stored value), so each test is
   *  self-contained regardless of file order. */
  function wireToggle(): HTMLButtonElement {
    localStorage.removeItem("animin-demo-motion");
    document.body.innerHTML = TOGGLE_HTML;
    const button = document.querySelector(
      "#motion-toggle",
    ) as HTMLButtonElement;
    wireMotionToggle(button);
    return button;
  }

  it("every option path replays the current duration and delay", () => {
    // The toggle must be off for the runs to carry the chosen values:
    // on a reduced-motion OS the toggle defaults on and the runs are
    // instant by design (§6.5) — the audit below is the no-degradation
    // case, and the toggle tests pin which state is which.
    wireToggle();
    mountGallery();
    const card = document.querySelector(
      '.gallery-card[data-preset="fade-up"]',
    ) as HTMLElement;
    const setSlider = (key: string, value: string): void => {
      const slider = document.querySelector(
        `[data-panel-control="${key}"]`,
      ) as HTMLInputElement;
      const stops =
        PANEL_SLIDER_STOPS[key as keyof typeof PANEL_SLIDER_STOPS];
      slider.value = String(stops.indexOf(Number(value)));
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    };
    setSlider("duration", "2000");
    setSlider("delay", "500");
    expect(cardShownConfig(card)?.duration).toBe(2000);
    expect(cardShownConfig(card)?.delay).toBe(500);
    // Each push-button path replays all tiles with the cascade — fake
    // timers flush it inside the test, so no pending timer can fire
    // into the next test's animateCalls. Tile 0 (fade-up) is the first
    // run of each flush: its delay is exactly the shared delay, and
    // every call in the flush carries the shared duration. (The LAST
    // call is assemble's third child — the stagger adds 160 ms to its
    // delay, 660 — so the last call is the wrong place to read the
    // shared delay from.)
    vi.useFakeTimers();
    try {
      const click = (selector: string): void => {
        const before = animateCalls.length;
        (
          document.querySelector(selector) as HTMLButtonElement
        ).click();
        vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
        const flush = animateCalls.slice(before);
        expect(flush).toHaveLength(GALLERY_RUN_CALLS);
        expect(flush[0]?.options.duration).toBe(2000);
        expect(flush[0]?.options.delay).toBe(500);
        expect(flush.every((c) => c.options.duration === 2000)).toBe(true);
      };
      click('[data-panel-easing="smooth"]');
      click('[data-panel-easing="linear"]');
      click("[data-panel-play]");
      click('[data-panel-mode="out"]');
      click('[data-panel-direction="down"]');
    } finally {
      vi.useRealTimers();
    }
  });

  it("motionConfig() is a true switch: off passes reducedMotion 'off', on passes 'instant'", () => {
    const button = wireToggle();
    // This file's matchMedia stub is no-preference: default off.
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(motionConfig()).toEqual({ reducedMotion: "off" });
    expect(effectiveDegradation()).toBeNull();
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(true);
    button.click();
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(motionConfig()).toEqual({ reducedMotion: "instant" });
    expect(effectiveDegradation()).toBe("instant");
    expect(document.documentElement.dataset.motion).toBe("reduced");
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(false);
    button.click();
    expect(motionConfig()).toEqual({ reducedMotion: "off" });
    expect(effectiveDegradation()).toBeNull();
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(true);
  });

  it("on a reduced-motion OS the toggle defaults on and the notice shows", () => {
    // Override the file's no-preference matchMedia stub for this test.
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    const button = wireToggle();
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(motionConfig()).toEqual({ reducedMotion: "instant" });
    expect(effectiveDegradation()).toBe("instant");
    expect(document.documentElement.dataset.motion).toBe("reduced");
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(false);
    // And switching it off is the escape: full motion, notice hidden.
    button.click();
    expect(motionConfig()).toEqual({ reducedMotion: "off" });
    expect(effectiveDegradation()).toBeNull();
    expect(
      document.querySelector("[data-motion-note]")?.hasAttribute("hidden"),
    ).toBe(true);
  });

  it("the demo spec locks the toggle semantics and the gallery notice", () => {
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain('passes `reducedMotion: "off"`');
    expect(demoSpec).toContain("[data-motion-note]");
    expect(demoSpec).toContain("2000 ms duration slider ran in 0 ms");
    expect(demoSpec).toContain(
      "Every replay runs the shown values (#85)",
    );
  });

  it("the built gallery carries the motion notice, hidden by default", () => {
    const html = readFileSync(
      join(process.cwd(), "demo", "index.html"),
      "utf8",
    );
    expect(html).toContain('data-motion-note hidden');
    expect(html).toContain("Reduced motion is on");
    expect(html).toContain("Turn off Reduce motion above");
  });
});

// --- Panel options (issue #94) -------------------------------------------
//
// Samir's report: the animations and the code snippets did not follow
// the panel options — duration 8000 ms ran at 2000 ms, and zoom-in
// read as a plain fade. The audit found two real defects: the per-tile
// duration clamp (the panel promised 8000, the tiles ran their own
// max) and the animation-level easing warping the offset-defined beats
// (§4.3). Every other option already worked — these tests pin the
// whole panel × tile matrix, code and run, so a regression in any
// option on any tile fails here. Fake timers are scoped to this
// describe: push-button taps replay all tiles with a 40 ms cascade.

describe("panel options (issue #94)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function allCards(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll(".gallery-card"),
    ) as HTMLElement[];
  }

  // The slider's value is the stop index (#97); tests name the stop
  // value they mean and the helper selects its index.
  function setPanelSlider(key: string, value: string): void {
    const slider = document.querySelector(
      `[data-panel-control="${key}"]`,
    ) as HTMLInputElement;
    const stops =
      PANEL_SLIDER_STOPS[key as keyof typeof PANEL_SLIDER_STOPS];
    const index = stops.indexOf(Number(value));
    if (index < 0) throw new Error(`${value} is not a ${key} stop`);
    slider.value = String(index);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function panelButton(selector: string): HTMLButtonElement {
    return document.querySelector(
      `[data-gallery-panel] ${selector}`,
    ) as HTMLButtonElement;
  }

  /** Click a panel push button and return the replay it triggers. */
  function clickFlush(selector: string) {
    const before = animateCalls.length;
    panelButton(selector).click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const flush = animateCalls.slice(before);
    expect(flush).toHaveLength(GALLERY_RUN_CALLS);
    return flush;
  }

  /** Click Play and return the replay it triggers. */
  function playFlush() {
    const before = animateCalls.length;
    panelButton("[data-panel-play]").click();
    vi.advanceTimersByTime(22 * PLAY_CASCADE_MS);
    const flush = animateCalls.slice(before);
    expect(flush).toHaveLength(GALLERY_RUN_CALLS);
    return flush;
  }

  /** The run of one card, found by its sample element — tile order. */
  function runOf(flush: typeof animateCalls, preset: string) {
    const card = document.querySelector(
      `.gallery-card[data-preset="${preset}"]`,
    ) as HTMLElement;
    const target = sampleElement(card);
    const call = flush.find((c) => c.target === target);
    expect(call).toBeDefined();
    return call!;
  }

  it("duration 8000: every card's code and every run carry 8000", () => {
    mountGallery();
    setPanelSlider("duration", "8000");
    for (const card of allCards()) {
      expect(cardShownConfig(card)?.duration).toBe(8000);
    }
    const flush = playFlush();
    expect(flush.every((c) => c.options.duration === 8000)).toBe(true);
  });

  it("easing: the chosen curve rides the keyframes, the animation level stays linear", () => {
    mountGallery();
    const smooth = clickFlush('[data-panel-easing="smooth"]');
    expect(
      smooth.every(
        (c) => c.keyframes[0].easing === "cubic-bezier(0.22, 1, 0.36, 1)",
      ),
    ).toBe(true);
    expect(smooth.every((c) => c.options.easing === "linear")).toBe(true);
    const linear = clickFlush('[data-panel-easing="linear"]');
    expect(linear.every((c) => c.keyframes[0].easing === "linear")).toBe(
      true,
    );
    expect(linear.every((c) => c.options.easing === "linear")).toBe(true);
  });

  it("Mode Exit: the fade-up run inverts — opacity 1 to 0", () => {
    mountGallery();
    const flush = clickFlush('[data-panel-mode="out"]');
    const fadeUp = runOf(flush, "fade-up");
    expect(fadeUp.keyframes[0]).toMatchObject({
      opacity: 1,
      transform: "translate(0px, 0px)",
    });
    expect(fadeUp.keyframes.at(-1)).toMatchObject({
      opacity: 0,
      transform: "translate(0px, 100px)",
    });
  });

  it("Direction Left: the Directional fade run travels left", () => {
    mountGallery();
    const flush = clickFlush('[data-panel-direction="left"]');
    const fade = runOf(flush, "fade-left");
    expect(fade.keyframes[0]).toMatchObject({
      opacity: 0,
      // fade-left enters from the right, moving left — the direction
      // names the motion, not the origin (src/presets/fade-left.ts).
      transform: "translate(100px, 0px)",
    });
    expect(fade.keyframes.at(-1)).toMatchObject({
      opacity: 1,
      transform: "translate(0px, 0px)",
    });
  });

  it("delay 500: every run starts 500 ms late; assemble children keep their stagger on top", () => {
    mountGallery();
    setPanelSlider("delay", "500");
    const flush = playFlush();
    expect(flush.slice(0, -3).every((c) => c.options.delay === 500)).toBe(
      true,
    );
    // Applied gap default 320 (#134) stacks on the 500 ms delay.
    expect(flush.slice(-3).map((c) => c.options.delay)).toEqual([
      500, 820, 1140,
    ]);
  });

  it("distance 50: the fade-up run travels 50 px", () => {
    mountGallery();
    setPanelSlider("distance", "50");
    const flush = playFlush();
    const fadeUp = runOf(flush, "fade-up");
    expect(fadeUp.keyframes[0]).toMatchObject({
      transform: "translate(0px, 50px)",
    });
  });

  it("stagger gap 160: the assemble children start 160 ms apart", () => {
    mountGallery();
    setPanelSlider("gap", "160");
    const flush = playFlush();
    expect(flush.slice(-3).map((c) => c.options.delay)).toEqual([0, 160, 320]);
  });

  it("zoom-in follows its type at the panel duration: two beats, 8000 ms", () => {
    mountGallery();
    setPanelSlider("duration", "8000");
    const flush = playFlush();
    const zoom = runOf(flush, "zoom-in");
    expect(zoom.options.duration).toBe(8000);
    expect(zoom.keyframes.map((k) => k.offset)).toEqual([0, 0.5, 1]);
    expect(zoom.keyframes[0]).toMatchObject({
      opacity: 0,
      transform: "scale(0.8)",
    });
    expect(zoom.keyframes[1]).toMatchObject({
      opacity: 1,
      transform: "scale(0.8)",
    });
    expect(zoom.keyframes[2]).toMatchObject({
      opacity: 1,
      transform: "scale(1)",
    });
  });

  it("the specs lock the unclamped duration and the per-keyframe easing", () => {
    const demoSpec = readFileSync(
      join(process.cwd(), "docs", "demo", "spec.md"),
      "utf8",
    );
    expect(demoSpec).toContain(
      "the stop value applies to every tile it governs, unclamped (#94",
    );
    expect(demoSpec).toContain(
      "Duration is not clamped per tile (#94)",
    );
    const libSpec = readFileSync(
      join(process.cwd(), "docs", "prd", "spec.md"),
      "utf8",
    );
    expect(libSpec).toContain("Easing lives on the keyframes (#94)");
    expect(libSpec).toContain(
      "The animation-level easing is `linear` on both paths",
    );
  });
});
