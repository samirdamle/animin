// Demo chrome (demo spec §6.4, §6.5, §7.3; step D3).
//
// Shared by every scene: the theme + motion toggles, the copy helper,
// the reduced-motion config spread, and the "View config" filler.
// Scenes import from here so the chrome behaves identically everywhere
// and the config JSON shown on the page is the config the wiring runs
// (no drift by construction).

import type { AnimationConfig } from "@samirdamle/animin";

const THEME_KEY = "animin-demo-theme";
const MOTION_KEY = "animin-demo-motion";

// --- Reduced motion (demo spec §6.5) -------------------------------------
// The header toggle is the demo's motion switch, and it means what it
// says (#85): when on, every animin()/sequence() call the demo makes
// spreads motionConfig() in and passes reducedMotion: "instant"; when
// off, it passes reducedMotion: "off" — full motion at the chosen
// duration, on any OS. The old shape (off passed nothing, so the
// library default "auto" still capped duration at 200 ms on a
// reduced-motion OS) made the toggle a lie: off did not mean off, and
// the gallery's duration slider promised 2000 ms while the animation
// ran in 0 ms. Default state follows the OS; the toggle overrides it
// and persists in localStorage. The toggle affects the next run of
// each animation, not a running one. CSS-path (scan-wired) elements
// are degraded by the stylesheet rule in styles.css instead.
let reduced = false;

export function isReducedMotion(): boolean {
  return reduced;
}

/** Spread into every demo config at creation time. The toggle is a
 *  true switch (#85): on passes "instant", off passes "off" — full
 *  motion at the chosen duration, on any OS. Never `{}`: an empty
 *  spread would fall back to the library default "auto", which still
 *  caps duration at 200 ms on a reduced-motion OS. */
export function motionConfig(): { reducedMotion: "instant" | "off" } {
  return reduced ? { reducedMotion: "instant" } : { reducedMotion: "off" };
}

/**
 * The degradation actually in force for a run made right now: the
 * toggle (on → "instant") wins; when it is off the demo passes "off",
 * so the OS preference no longer degrades demo runs and there is
 * nothing to track — null. The player (player.ts) uses this so its
 * progress bar tracks the same reality the runs do.
 */
export function effectiveDegradation(): "instant" | null {
  return reduced ? "instant" : null;
}

// --- Theme toggle (demo spec §5.3) ---------------------------------------
// Persists in localStorage; the OS-dark default (no stored preference)
// comes from the media query in tokens.css, so first paint is right
// even before this module loads.
export function wireThemeToggle(button: HTMLButtonElement): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    stored = null;
  }
  const apply = (theme: "light" | "dark"): void => {
    document.documentElement.dataset.theme = theme;
    button.setAttribute("aria-pressed", String(theme === "dark"));
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage unavailable (private mode, blocked) — the toggle still
      // works for this session; the preference just does not persist.
    }
  };
  if (stored === "light" || stored === "dark") apply(stored);
  button.addEventListener("click", () => {
    apply(
      document.documentElement.dataset.theme === "dark" ? "light" : "dark",
    );
  });
}

// --- Motion toggle (demo spec §6.5) --------------------------------------
export function wireMotionToggle(button: HTMLButtonElement): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(MOTION_KEY);
  } catch {
    stored = null;
  }
  const apply = (on: boolean): void => {
    reduced = on;
    button.setAttribute("aria-pressed", String(on));
    if (on) document.documentElement.dataset.motion = "reduced";
    else delete document.documentElement.dataset.motion;
    // The gallery notice (#85): visible exactly while reduced motion
    // is in force, so the user sees WHY the animations run instantly
    // and where the switch is.
    for (const note of Array.from(
      document.querySelectorAll("[data-motion-note]"),
    )) {
      (note as HTMLElement).hidden = !on;
    }
    // The gallery (§6.5, #91) disables Loop/Play while the toggle is
    // on and cancels any gallery loops already running — a bare change
    // of the module variable would not reach it.
    document.dispatchEvent(
      new CustomEvent("animin:motion-change", {
        detail: { reduced: on },
      }),
    );
    try {
      localStorage.setItem(MOTION_KEY, on ? "on" : "off");
    } catch {
      // See wireThemeToggle: session-only is fine.
    }
  };
  // Default state follows the OS (§6.5); a stored choice overrides it.
  const osReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  apply(stored === "on" ? true : stored === "off" ? false : osReduced);
  button.addEventListener("click", () => apply(!reduced));
}

// --- Debug mode (#125) ---------------------------------------------------
// The URL is the state: ?debug=true enables on load, anything else is
// off, and the toggle rewrites the URL with replaceState (other params
// and the hash preserved, no reload, no localStorage) so a debug link
// is shareable. The gallery listens for the change event and shows or
// hides each tile's applied-styles block.
let debug = false;

export function isDebug(): boolean {
  return debug;
}

/** True only for exactly `debug=true` in a query string (#125). */
export function parseDebug(search: string): boolean {
  return new URLSearchParams(search).get("debug") === "true";
}

export function wireDebugToggle(button: HTMLButtonElement): void {
  const apply = (on: boolean, updateUrl: boolean): void => {
    debug = on;
    button.setAttribute("aria-pressed", String(on));
    if (on) document.documentElement.dataset.debug = "true";
    else delete document.documentElement.dataset.debug;
    if (updateUrl) {
      const url = new URL(window.location.href);
      if (on) url.searchParams.set("debug", "true");
      else url.searchParams.delete("debug");
      window.history.replaceState(null, "", url);
    }
    document.dispatchEvent(
      new CustomEvent("animin:debug-change", { detail: { debug: on } }),
    );
  };
  apply(parseDebug(window.location.search), false);
  button.addEventListener("click", () => apply(!debug, true));
}

// --- Header menu (#125) --------------------------------------------------
// A native popover: the platform owns light-dismiss, Esc, and top-layer
// placement; popovertarget (not invoker commands) for the widest
// Safari support. The toggle buttons inside stay usable — activating
// one does not close the menu. aria-expanded is synced from the
// popover's toggle event. Where popover is unsupported (old browsers,
// jsdom) a minimal fallback toggles the same box with a class and
// closes on Esc / outside click; no polyfill dependency.
export function wireHeaderMenu(
  button: HTMLButtonElement,
  menu: HTMLElement,
): void {
  const supported =
    "popover" in HTMLElement.prototype &&
    typeof (menu as HTMLElement & { showPopover?: unknown }).showPopover ===
      "function";
  if (supported) {
    menu.addEventListener("toggle", (event) => {
      const open = (event as ToggleEvent).newState === "open";
      button.setAttribute("aria-expanded", String(open));
    });
    return;
  }
  const setOpen = (open: boolean): void => {
    menu.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
  };
  button.addEventListener("click", () => {
    setOpen(!menu.classList.contains("is-open"));
  });
  document.addEventListener("click", (event) => {
    const target = event.target as Node | null;
    if (
      menu.classList.contains("is-open") &&
      target &&
      !menu.contains(target) &&
      !button.contains(target)
    ) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("is-open")) {
      setOpen(false);
      button.focus();
    }
  });
}

// --- Copy helper (demo spec §6.4) ----------------------------------------
// Clipboard API with a textarea + execCommand fallback. Success shows
// "Copied ✓" for 1.5 s; failure is never silent — the button says so.
export async function copyText(text: string, button: HTMLElement): Promise<void> {
  const original = button.textContent ?? "";
  const restore = (message: string, ms: number): void => {
    button.textContent = message;
    window.setTimeout(() => {
      button.textContent = original;
    }, ms);
  };
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      if (!ok) throw new Error("execCommand copy failed");
    }
    restore("Copied ✓", 1500);
  } catch {
    restore("Copy failed — select the text manually", 3000);
  }
}

/**
 * Wire every copy button under `root`: `data-copy-text` copies the
 * literal text; `data-copy-from="#id"` copies the target's text.
 * Delegated, so buttons added later (gallery cards) work too.
 */
export function wireCopyButtons(root: ParentNode = document): void {
  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest?.("[data-copy-text], [data-copy-from]");
    if (!(button instanceof HTMLElement)) return;
    const literal = button.dataset.copyText;
    if (literal !== undefined) {
      void copyText(literal, button);
      return;
    }
    const from = button.dataset.copyFrom;
    if (from) {
      const source = document.querySelector(from);
      if (source) void copyText(source.textContent ?? "", button);
    }
  });
}

// --- View config (demo spec §6.1) ----------------------------------------
// Fill a <code>/<pre> with the JSON of the config the wiring actually
// runs. Call it with the same object the scene passes to animin() —
// the shown config can then never drift from the live one.
export function showConfig(selector: string, value: unknown): void {
  const el = document.querySelector(selector);
  if (el) el.textContent = JSON.stringify(value, null, 2);
}

/** Fill a <code>/<pre> with verbatim markup (e.g. the story scene's
 *  figure HTML, read from the DOM itself — no drift by construction). */
export function showMarkup(selector: string, markup: string): void {
  const el = document.querySelector(selector);
  if (el) el.textContent = markup;
}
