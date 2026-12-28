// @vitest-environment jsdom
// Early-click buffer tests (issue #59; demo spec §6.1).
//
// The bug: the demo buttons are server-rendered and clickable before
// demo.js wires them (a module script runs after parsing), so a click
// landing in that window was silently lost — zero pixel change, no
// error. The inline script in demo/index.html buffers such clicks;
// drainEarlyClicks() (demo/src/early-clicks.ts) replays them once
// wired.
//
// The inline snippet is tested as shipped: it is extracted from
// demo/index.html and eval'd here, so the test pins the real snippet,
// not a copy of it. jsdom pins wiring, not paint (§16): the WAAPI fake
// records every animate() call.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@samirdamle/animin/presets";
import { animateCalls, installWaapi, resetWaapi } from "./waapi";
import { renderGallery } from "../scripts/gallery.mjs";
import { wireGallery } from "../demo/src/gallery";
import { drainEarlyClicks } from "../demo/src/early-clicks";

type EarlyWindow = {
  __animinEarlyClicks?: Element[];
  __animinReady?: boolean;
};

const win = () => window as unknown as EarlyWindow;

// The shipped snippet, extracted from demo/index.html — evaluated once
// so its capture listener is installed exactly once for this file.
const INDEX_HTML = readFileSync(
  join(process.cwd(), "demo", "index.html"),
  "utf8",
);
const SNIPPET = INDEX_HTML.match(
  /<script>([\s\S]*?__animinEarlyClicks[\s\S]*?)<\/script>/,
)?.[1];
if (SNIPPET === undefined) {
  throw new Error("early-click snippet missing from demo/index.html");
}
eval(SNIPPET);

const PRESETS = (
  JSON.parse(readFileSync(join(process.cwd(), "presets.json"), "utf8")) as {
    presets: {
      name: string;
      family: string;
      description: string;
      natural: "enter" | "exit" | null;
      defaults: Record<string, unknown>;
    }[];
  }
).presets;

function renderFullGallery(): void {
  document.body.innerHTML = renderGallery(PRESETS);
  // Play runs ALL 22 tiles now (#91), so the draw-in tile runs on
  // every Play — jsdom has no SVG geometry API, so stub its
  // getTotalLength() or the run throws inside the cascade timer.
  const drawIn = document.querySelector(
    '.gallery-card[data-preset="draw-in"] .sample-svg path',
  ) as unknown as { getTotalLength: () => number } | null;
  if (drawIn) drawIn.getTotalLength = () => 100;
}

function playButton(): HTMLButtonElement {
  // The panel Play (#91): the first [data-panel-play] is the panel's
  // own button (the bar's comes later in the markup).
  const btn = document.querySelector("[data-panel-play]");
  if (!(btn instanceof HTMLButtonElement)) {
    throw new Error("no panel Play button");
  }
  return btn;
}

beforeEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  resetWaapi();
  installWaapi();
  // Fresh buffer state per test; the snippet's listener persists.
  win().__animinEarlyClicks = [];
  delete win().__animinReady;
  vi.stubGlobal("matchMedia", undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("early-click buffer (issue #59)", () => {
  it("replays a Play click that landed before wiring", () => {
    renderFullGallery();
    const btn = playButton();
    // Before wiring: the click does nothing — the bug, reproduced.
    btn.click();
    expect(animateCalls).toHaveLength(0);
    expect(win().__animinEarlyClicks).toHaveLength(1);

    wireGallery();
    drainEarlyClicks();
    expect(animateCalls).toHaveLength(1);
    expect(animateCalls[0].anim.playState).toBe("running");
    expect(win().__animinEarlyClicks).toHaveLength(0);
  });

  it("replays every early click, in order", () => {
    renderFullGallery();
    const btn = playButton();
    btn.click();
    btn.click();
    expect(win().__animinEarlyClicks).toHaveLength(2);

    wireGallery();
    drainEarlyClicks();
    // Both honored: the second interrupts the first (§5.3).
    expect(animateCalls).toHaveLength(2);
    expect(animateCalls[0].anim.calls).toContain("cancel");
    expect(animateCalls[1].anim.playState).toBe("running");
  });

  it("does not queue — or double-play — a click after wiring", () => {
    renderFullGallery();
    wireGallery();
    drainEarlyClicks();
    const btn = playButton();
    btn.click();
    expect(animateCalls).toHaveLength(1);
    expect(win().__animinEarlyClicks).toHaveLength(0);

    // A second drain replays nothing.
    drainEarlyClicks();
    expect(animateCalls).toHaveLength(1);
  });

  it("replays a click on any button, not just gallery Play", () => {
    document.body.innerHTML = '<button type="button" id="hero-replay">Replay</button>';
    const btn = document.getElementById("hero-replay") as HTMLButtonElement;
    btn.click();
    expect(win().__animinEarlyClicks).toHaveLength(1);

    let calls = 0;
    btn.addEventListener("click", () => {
      calls += 1;
    });
    drainEarlyClicks();
    expect(calls).toBe(1);
    expect(win().__animinEarlyClicks).toHaveLength(0);
  });

  it("never queues a copy button — clipboard needs a user gesture", () => {
    renderFullGallery();
    const copy = document.querySelector(
      '.gallery-card[data-preset="shake"] [data-copy-from]',
    ) as HTMLButtonElement;
    copy.click();
    expect(win().__animinEarlyClicks).toHaveLength(0);
  });

  it("skips a queued button that left the page before the drain", () => {
    document.body.innerHTML = '<button type="button" id="gone">Gone</button>';
    const btn = document.getElementById("gone") as HTMLButtonElement;
    let calls = 0;
    btn.click();
    expect(win().__animinEarlyClicks).toHaveLength(1);
    btn.remove();
    btn.addEventListener("click", () => {
      calls += 1;
    });
    drainEarlyClicks();
    expect(calls).toBe(0);
    expect(win().__animinEarlyClicks).toHaveLength(0);
  });

  it("is a no-op when nothing was ever queued", () => {
    renderFullGallery();
    wireGallery();
    expect(() => drainEarlyClicks()).not.toThrow();
    expect(animateCalls).toHaveLength(0);
    expect(win().__animinReady).toBe(true);
  });
});
