// Early-click replay (issue #59; demo spec §6.1).
//
// The inline script in demo/index.html buffers clicks on demo buttons
// that land before this bundle wires them (module scripts run after
// parsing, so the server-rendered buttons are clickable first). This
// module drains that buffer once, at the end of main.ts — after every
// wiring call, so each replayed click hits a live listener.
//
// The ready flag is set BEFORE replaying: the capture listener in the
// inline script re-fires for each replayed click, and the flag is what
// stops it re-queueing them. Setting it first also means a click that
// lands after wiring is never queued. The wiring calls in main.ts run
// synchronously in one task, so no click can land half-wired — a click
// is either fully before wiring (queued, replayed once) or fully after
// (handled live, never queued). Copy buttons were never queued (the
// inline script excludes them), so the drain cannot replay one.

interface EarlyClickWindow {
  __animinEarlyClicks?: Element[];
  __animinReady?: boolean;
}

export function drainEarlyClicks(root: ParentNode = document): void {
  const w = window as unknown as EarlyClickWindow;
  w.__animinReady = true;
  const queued = w.__animinEarlyClicks ?? [];
  w.__animinEarlyClicks = [];
  for (const el of queued) {
    // The button may have left the page since the click (the gallery
    // never re-renders, but a replay must not resurrect a dead node).
    if (!root.contains(el)) continue;
    (el as HTMLElement).click();
  }
}
