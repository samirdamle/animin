// Scene D — Story: "tell it in pictures" (demo spec §4.4).
//
// The attribute-surface showcase: the chapters' motion is declared in
// markup (`data-animin-*`) and wired by the library's scan() — this
// module wires no motion itself, only the Replay button and the
// "View config" block.
//
// Replay: scan() skips elements marked `data-animin-wired`, so Replay
// removes the marker inside the story scope and scans again. The CSS
// path re-fires on intersection (a fresh observer fires immediately
// for chapters already in view), so a chapter replays from the top.
// The chapter images are the picsum IDs from §4.4, except chapter 2:
// id/1016 measured 168,504 B — over the §10.2 per-image budget of
// 150 kB — so it is id/1029 (149,165 B, verified 200).

import { scan } from "@samirdamle/animin";
import { showMarkup } from "../chrome";

export function wireStory(root: ParentNode = document): void {
  const story = root.querySelector<HTMLElement>("#story");
  // The "View config" block shows the declarative markup itself, read
  // from the DOM — the shown spelling cannot drift from the live one.
  const firstFigure = story?.querySelector("figure");
  if (firstFigure) {
    showMarkup("#story-config", firstFigure.outerHTML);
  }
  root.querySelector("#story-replay")?.addEventListener("click", () => {
    if (!story) return;
    for (const el of Array.from(
      story.querySelectorAll("[data-animin-wired]"),
    )) {
      el.removeAttribute("data-animin-wired");
    }
    scan(story);
  });
}
