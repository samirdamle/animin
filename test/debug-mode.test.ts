// @vitest-environment jsdom
// Demo debug mode (#125, #131): ?debug=true, hamburger menu, per-tile
// verify lines (config → live ✓/✗) + effective-CSS rendering read
// from the live Animation objects. WAAPI generates no CSS; the block
// must never present a fake stylesheet or a JSON dump.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@samirdamle/animin/presets";
import { renderGallery } from "../scripts/gallery.mjs";
import { debugBlockText, wireGallery } from "../demo/src/gallery";
import {
  isDebug,
  parseDebug,
  wireDebugToggle,
  wireHeaderMenu,
  wireMotionToggle,
  wireThemeToggle,
} from "../demo/src/chrome";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";

const PRESETS = (
  JSON.parse(readFileSync(join(process.cwd(), "presets.json"), "utf8")) as {
    presets: never[];
  }
).presets;

function setUrl(url: string): void {
  window.history.replaceState(null, "", url);
}

function mountHeader(): {
  menuButton: HTMLButtonElement;
  menu: HTMLElement;
  theme: HTMLButtonElement;
  motion: HTMLButtonElement;
  debugButton: HTMLButtonElement;
} {
  document.body.innerHTML =
    '<header><button type="button" id="menu-toggle" aria-label="Menu" aria-haspopup="true" aria-expanded="false" popovertarget="header-menu"></button>' +
    '<div id="header-menu" class="header-menu" popover="auto" aria-label="Menu">' +
    '<button type="button" id="theme-toggle" aria-pressed="false">Theme</button>' +
    '<button type="button" id="motion-toggle" aria-pressed="false">Reduce motion</button>' +
    '<button type="button" id="debug-toggle" aria-pressed="false">Debug</button></div></header>';
  const menuButton = document.querySelector<HTMLButtonElement>("#menu-toggle")!;
  const menu = document.querySelector<HTMLElement>("#header-menu")!;
  const theme = document.querySelector<HTMLButtonElement>("#theme-toggle")!;
  const motion = document.querySelector<HTMLButtonElement>("#motion-toggle")!;
  const debugButton =
    document.querySelector<HTMLButtonElement>("#debug-toggle")!;
  wireThemeToggle(theme);
  wireMotionToggle(motion);
  wireDebugToggle(debugButton);
  wireHeaderMenu(menuButton, menu);
  return { menuButton, menu, theme, motion, debugButton };
}

function mountGalleryWithDebug(url: string): HTMLButtonElement {
  setUrl(url);
  document.body.innerHTML =
    '<button type="button" id="motion-toggle" aria-pressed="false">Reduce motion</button>' +
    '<button type="button" id="debug-toggle" aria-pressed="false">Debug</button>' +
    renderGallery(PRESETS);
  wireMotionToggle(
    document.querySelector<HTMLButtonElement>("#motion-toggle")!,
  );
  const drawIn = document.querySelector(
    '.gallery-card[data-preset="draw-in"] .sample-svg path',
  ) as unknown as { getTotalLength: () => number } | null;
  if (drawIn) drawIn.getTotalLength = () => 100;
  const debugButton =
    document.querySelector<HTMLButtonElement>("#debug-toggle")!;
  wireDebugToggle(debugButton);
  wireGallery();
  return debugButton;
}

function card(preset: string): HTMLElement {
  return document.querySelector<HTMLElement>(
    `.gallery-card[data-preset="${preset}"]`,
  )!;
}

function debugText(preset: string): string {
  return card(preset).querySelector(".card-debug")!.textContent!;
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  delete document.documentElement.dataset.debug;
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.motion;
  localStorage.clear();
  resetWaapi();
  installWaapi();
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
  setUrl("/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("debug URL state (#125)", () => {
  it("parseDebug is true only for exactly debug=true", () => {
    expect(parseDebug("?debug=true")).toBe(true);
    expect(parseDebug("?debug=false")).toBe(false);
    expect(parseDebug("?debug=1")).toBe(false);
    expect(parseDebug("?debug=")).toBe(false);
    expect(parseDebug("")).toBe(false);
    expect(parseDebug("?x=1&debug=true")).toBe(true);
  });

  it("?debug=true enables on load; toggle rewrites URL preserving params+hash, no storage", () => {
    setUrl("/?foo=bar&debug=true#gallery");
    const { debugButton } = mountHeader();
    expect(isDebug()).toBe(true);
    expect(debugButton.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.debug).toBe("true");

    debugButton.click();
    expect(isDebug()).toBe(false);
    expect(window.location.search).toBe("?foo=bar");
    expect(window.location.hash).toBe("#gallery");
    expect(document.documentElement.dataset.debug).toBeUndefined();

    debugButton.click();
    expect(isDebug()).toBe(true);
    expect(window.location.search).toBe("?foo=bar&debug=true");
    expect(window.location.hash).toBe("#gallery");
    expect(
      Object.keys(localStorage).some((k) => k.includes("debug")),
    ).toBe(false);
  });

  it("absent/false/other values load off", () => {
    for (const url of ["/", "/?debug=false", "/?debug=yes"]) {
      setUrl(url);
      const { debugButton } = mountHeader();
      expect(isDebug()).toBe(false);
      expect(debugButton.getAttribute("aria-pressed")).toBe("false");
    }
  });
});

describe("header menu (#125)", () => {
  it("index.html puts Theme/Reduce motion/Debug in a popover behind a hamburger", () => {
    const html = readFileSync(join(process.cwd(), "demo/index.html"), "utf8");
    expect(html).toContain('id="menu-toggle"');
    expect(html).toContain('aria-label="Menu"');
    expect(html).toContain('popovertarget="header-menu"');
    expect(html).toContain('id="header-menu"');
    expect(html).toContain('popover="auto"');
    const menu = html.slice(html.indexOf('id="header-menu"'));
    expect(menu.indexOf('id="theme-toggle"')).toBeGreaterThan(-1);
    expect(menu.indexOf('id="motion-toggle"')).toBeGreaterThan(
      menu.indexOf('id="theme-toggle"'),
    );
    expect(menu.indexOf('id="debug-toggle"')).toBeGreaterThan(
      menu.indexOf('id="motion-toggle"'),
    );
    expect(menu).toContain(">Debug</button>");
  });

  it("fallback menu opens/closes, aria-expanded syncs, toggles work and stay open", () => {
    const { menuButton, menu, theme, motion, debugButton } = mountHeader();
    expect(menu.classList.contains("is-open")).toBe(false);
    menuButton.click();
    expect(menu.classList.contains("is-open")).toBe(true);
    expect(menuButton.getAttribute("aria-expanded")).toBe("true");

    theme.click();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(theme.getAttribute("aria-pressed")).toBe("true");
    expect(menu.classList.contains("is-open")).toBe(true);

    motion.click();
    expect(motion.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.motion).toBe("reduced");
    expect(menu.classList.contains("is-open")).toBe(true);

    debugButton.click();
    expect(isDebug()).toBe(true);
    expect(menu.classList.contains("is-open")).toBe(true);

    // Outside click closes.
    document.body.click();
    expect(menu.classList.contains("is-open")).toBe(false);
    expect(menuButton.getAttribute("aria-expanded")).toBe("false");

    // Hamburger toggles; Esc closes.
    menuButton.click();
    expect(menu.classList.contains("is-open")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(menu.classList.contains("is-open")).toBe(false);
    menuButton.click();
    menuButton.click();
    expect(menu.classList.contains("is-open")).toBe(false);
  });
});

describe("gallery debug blocks (#125, #131)", () => {
  it("debug off: every block hidden; on via ?debug=true: visible below code, not run yet", () => {
    mountGalleryWithDebug("/");
    const blocks = Array.from(document.querySelectorAll(".card-debug"));
    expect(blocks).toHaveLength(22);
    expect(blocks.every((b) => (b as HTMLElement).hidden)).toBe(true);

    mountGalleryWithDebug("/?debug=true");
    const fade = card("fade");
    const block = fade.querySelector<HTMLElement>(".card-debug")!;
    expect(block.hidden).toBe(false);
    // Below the code snippet, before the actions.
    const order = Array.from(fade.children).map((el) => el.className);
    expect(order.indexOf("card-debug")).toBe(order.indexOf("card-config") + 1);
    expect(debugText("fade")).toContain("/* not run yet */");
    expect(debugText("fade")).not.toContain("resolvedConfig");
  });

  it("fade + zoom-in at 8000ms: verify lines pass, effective CSS matches live run, no JSON", () => {
    vi.useFakeTimers();
    mountGalleryWithDebug("/?debug=true");
    // Run fade at the applied 4000 ms panel default (#134) first,
    // then move the duration slider: before the release replay
    // lands, the block must show the mismatch (config 8000 vs live
    // 4000), not paper over it.
    card("fade").querySelector<HTMLElement>(".sample")!.click();
    expect(debugText("fade")).toContain("✓ duration 4000ms → 4000ms");
    const slider = document.querySelector<HTMLInputElement>(
      '[data-panel-control="duration"]',
    )!;
    slider.value = "5";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    expect(debugText("fade")).toContain("✗ duration 8000ms → 4000ms");
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(21 * 40);

    for (const preset of ["fade", "zoom-in"]) {
      const text = debugText(preset);
      // Verification first: every field passes against the live run.
      expect(text).toContain("Debug — verify config → live");
      expect(text).toContain("✓ duration 8000ms → 8000ms");
      expect(text).toContain("✓ delay 0ms → 0ms");
      expect(text).toContain(
        "✓ easing smooth → cubic-bezier(0.22, 1, 0.36, 1) (on keyframes)",
      );
      expect(text).toContain("✓ iterations 1 → 1");
      expect(text).toContain("✓ direction normal → normal");
      expect(text).toContain("✓ fill both → both");
      expect(text).toContain("✓ inline --an-duration 8000ms");
      expect(text).not.toContain("✗");
      // Effective CSS second, rendered from the live timing/keyframes.
      expect(text.indexOf("✓ duration")).toBeLessThan(
        text.indexOf("animation-duration:"),
      );
      expect(text).toContain("animation-duration: 8000ms;");
      expect(text).toContain(
        "animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);",
      );
      expect(text).toContain("animation-fill-mode: both;");
      expect(text).toContain("animation-name: waapi-live;");
      expect(text).toContain("@keyframes waapi-live {");
      expect(text).toContain("--an-duration: 8000ms;");
      // No JSON dump remains.
      expect(text).not.toContain("resolvedConfig");
      expect(text).not.toContain('"preset"');
      // The live run really is the 8000 ms one the block describes.
      const live = animateCalls.filter(
        (c) => c.target === card(preset).querySelector(".sample-square"),
      );
      expect(live[live.length - 1]!.anim.effect.getTiming().duration).toBe(
        8000,
      );
    }
    // Zoom-in's two beats are visible in stops and rendered keyframes.
    expect(debugText("zoom-in")).toContain("keyframes 3 stops @ 0% 50% 100%");
    expect(debugText("zoom-in")).toContain("50% {");
    expect(debugText("fade")).toContain("0% { opacity: 0;");
  });

  it("assemble shows three child sections with staggered delays", () => {
    mountGalleryWithDebug("/?debug=true");
    card("assemble").querySelector<HTMLElement>(".sample")!.click();
    const text = debugText("assemble");
    expect(text).toContain("/* child 1:");
    expect(text).toContain("/* child 2:");
    expect(text).toContain("/* child 3:");
    expect(text).toContain("✓ duration 4000ms → 4000ms");
    expect(text).toContain("✓ delay 0ms → 0ms");
    expect(text).toContain("✓ delay 320ms → 320ms");
    expect(text).toContain("✓ delay 640ms → 640ms");
    expect(text).toContain("@keyframes waapi-live-3 {");
    expect(text).not.toContain("✗");
  });

  it("finish refreshes the snapshot state", () => {
    mountGalleryWithDebug("/?debug=true");
    card("fade").querySelector<HTMLElement>(".sample")!.click();
    expect(debugText("fade")).toContain("state: running");
    expect(debugText("fade")).toContain("animation-play-state: running;");
    const live = animateCalls.filter(
      (c) => c.target === card("fade").querySelector(".sample-square"),
    );
    live[live.length - 1]!.anim.finish();
    expect(debugText("fade")).toContain("state: finished");
    expect(debugText("fade")).toContain("animation-play-state: finished;");
  });

  it("toggling debug off hides blocks; on again re-renders the stored run", () => {
    const debugButton = mountGalleryWithDebug("/?debug=true");
    card("fade").querySelector<HTMLElement>(".sample")!.click();
    expect(debugText("fade")).toContain("✓ duration 4000ms → 4000ms");
    debugButton.click();
    expect(
      Array.from(document.querySelectorAll(".card-debug")).every(
        (b) => (b as HTMLElement).hidden,
      ),
    ).toBe(true);
    debugButton.click();
    expect(card("fade").querySelector<HTMLElement>(".card-debug")!.hidden).toBe(
      false,
    );
    expect(debugText("fade")).toContain("✓ duration 4000ms → 4000ms");
  });

  it("loop-on spin verifies infinite iterations", () => {
    vi.useFakeTimers();
    mountGalleryWithDebug("/?debug=true");
    document
      .querySelector<HTMLButtonElement>("[data-panel-loop]")!
      .click();
    vi.advanceTimersByTime(21 * 40);
    const text = debugText("spin");
    expect(text).toContain("✓ iterations infinite → infinite");
    expect(text).toContain("animation-iteration-count: infinite;");
    expect(text).not.toContain("✗");
  });

  it("every tile verifies clean at the applied panel defaults after Play (#134)", () => {
    vi.useFakeTimers();
    mountGalleryWithDebug("/?debug=true");
    document.querySelector<HTMLButtonElement>("[data-panel-play]")!.click();
    vi.advanceTimersByTime(21 * 40);
    for (const block of Array.from(document.querySelectorAll(".card-debug"))) {
      const preset = block.closest(".gallery-card")?.getAttribute("data-preset");
      expect(block.textContent, preset ?? "?").not.toContain("✗");
      expect(block.textContent, preset ?? "?").toContain(
        "✓ duration 4000ms → 4000ms",
      );
    }
  });

  it("mismatch unit: a live run that disagrees with config shows ✗ per field", () => {
    const target = document.createElement("div");
    target.className = "sample-square";
    document.body.append(target);
    target.style.setProperty("--an-duration", "600ms");
    target.style.setProperty("--an-easing", "cubic-bezier(0.22, 1, 0.36, 1)");
    const anim = {
      playState: "running",
      effect: {
        target,
        getTiming: () => ({
          duration: 600,
          delay: 0,
          easing: "linear",
          iterations: 1,
          direction: "normal",
          fill: "both",
        }),
        getKeyframes: () => [
          {
            offset: 0,
            computedOffset: 0,
            opacity: 0,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
          { offset: 1, computedOffset: 1, opacity: 1, easing: "linear" },
        ],
      },
    } as unknown as Animation;
    const text = debugBlockText(
      { preset: "fade", duration: 8000, easing: "smooth" },
      [anim],
    );
    expect(text).toContain("✗ duration 8000ms → 600ms");
    expect(text).toContain("✗ inline --an-duration 600ms");
    expect(text).toContain("✓ easing smooth →");
    expect(text).toContain("✓ fill both → both");
    // The CSS rendering still describes the live run, not the config.
    expect(text).toContain("animation-duration: 600ms;");
    // Platform bookkeeping (computedOffset) is not a CSS declaration.
    expect(text).not.toContain("computed-offset");
  });
});
