// @vitest-environment jsdom
// Demo debug mode (#125): ?debug=true, hamburger menu, per-tile
// applied styles/effects read from the live Animation objects.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@samirdamle/animin/presets";
import { renderGallery } from "../scripts/gallery.mjs";
import { wireGallery } from "../demo/src/gallery";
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

function debugPayload(preset: string): {
  resolvedConfig: Record<string, unknown>;
  lastRun:
    | string
    | {
        config: Record<string, unknown>;
        animations: Array<{
          target: string;
          timing: Record<string, unknown>;
          keyframes: Array<Record<string, unknown>>;
          inlineStyle: string;
        }>;
      };
} {
  const text = card(preset).querySelector(".card-debug")!.textContent!;
  return JSON.parse(text.slice(text.indexOf("{")));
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

describe("gallery debug blocks (#125)", () => {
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
    const payload = debugPayload("fade");
    expect(payload.resolvedConfig.preset).toBe("fade");
    expect(payload.resolvedConfig.reducedMotion).toBe("off");
    expect(payload.lastRun).toBe("not run yet");
  });

  it("fade + zoom-in debug equals the live animation timing/keyframes at panel duration", () => {
    vi.useFakeTimers();
    mountGalleryWithDebug("/?debug=true");
    // Duration slider to the 8000 ms stop (index 5), release replays.
    const slider = document.querySelector<HTMLInputElement>(
      '[data-panel-control="duration"]',
    )!;
    slider.value = "5";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    // Panel change updates resolved config before the replay lands.
    expect(debugPayload("fade").resolvedConfig.duration).toBe(8000);
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(21 * 40);

    for (const preset of ["fade", "zoom-in"]) {
      const payload = debugPayload(preset);
      expect(payload.resolvedConfig.duration).toBe(8000);
      if (typeof payload.lastRun === "string") throw new Error("no run");
      expect(payload.lastRun.config.duration).toBe(8000);
      expect(payload.lastRun.animations).toHaveLength(1);
      const shown = payload.lastRun.animations[0]!;
      const live = animateCalls.filter(
        (c) => c.target === card(preset).querySelector(".sample-square"),
      );
      const last = live[live.length - 1]!;
      expect(shown.timing).toEqual(last.anim.effect.getTiming());
      expect(shown.timing.duration).toBe(8000);
      expect(shown.keyframes).toEqual(
        JSON.parse(JSON.stringify(last.anim.effect.getKeyframes())),
      );
    }
    // Zoom-in's two beats are visible in the applied keyframes.
    const zoom = debugPayload("zoom-in");
    if (typeof zoom.lastRun === "string") throw new Error("no run");
    const offsets = zoom.lastRun.animations[0]!.keyframes.map((k) => k.offset);
    expect(offsets).toContain(0.5);
  });

  it("assemble shows its three child animations", () => {
    mountGalleryWithDebug("/?debug=true");
    card("assemble").querySelector<HTMLElement>(".sample")!.click();
    const payload = debugPayload("assemble");
    if (typeof payload.lastRun === "string") throw new Error("no run");
    expect(payload.lastRun.animations).toHaveLength(3);
    for (const anim of payload.lastRun.animations) {
      expect(anim.timing.duration).toBe(600);
    }
  });

  it("toggling debug off hides blocks; on again re-renders the stored run", () => {
    const debugButton = mountGalleryWithDebug("/?debug=true");
    card("fade").querySelector<HTMLElement>(".sample")!.click();
    expect(debugPayload("fade").lastRun).not.toBe("not run yet");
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
    expect(debugPayload("fade").lastRun).not.toBe("not run yet");
  });

  it("loop-on resolved config carries infinite iterations in debug", () => {
    vi.useFakeTimers();
    mountGalleryWithDebug("/?debug=true");
    document
      .querySelector<HTMLButtonElement>("[data-panel-loop]")!
      .click();
    vi.advanceTimersByTime(21 * 40);
    const payload = debugPayload("spin");
    expect(payload.resolvedConfig.iterations).toBe("infinite");
    if (typeof payload.lastRun === "string") throw new Error("no run");
    expect(payload.lastRun.animations[0]!.timing.iterations).toBe("Infinity");
  });
});
