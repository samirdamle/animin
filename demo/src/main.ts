// Demo entry (demo spec §7.1, §7.2).
//
// The demo consumes the library exactly as a user would — by name,
// through the package's own exports map (self-reference). A demo that
// imports `../src/` directly is forbidden.
//
// The presets live in demo/src/gallery.ts, imported as a USED value
// (PRESETS): a bare side-effect import of the barrel is silently
// tree-shaken away — the package declares "sideEffects": false — and
// the bundle then throws "expected a known preset name" at runtime.
// The core alone resolves no preset names (library §9.5).
import { VERSION, scan } from "@samirdamle/animin";
import {
  wireCopyButtons,
  wireDebugToggle,
  wireHeaderMenu,
  wireMotionToggle,
  wireThemeToggle,
} from "./chrome";
import { drainEarlyClicks } from "./early-clicks";
import { wireGallery } from "./gallery";
import { wirePlayground } from "./playground";
import { wirePlayer } from "./player";
import { wireProof } from "./proof";
import { wireHero } from "./scenes/hero";
import { wireDeck } from "./scenes/presentation";
import { wireExplainer } from "./scenes/explainer";
import { wireStory } from "./scenes/story";
import { wireUi } from "./scenes/ui";
import { wireCoverflow } from "./scenes/coverflow";

document.documentElement.dataset.animinVersion = VERSION;

const themeToggle = document.querySelector<HTMLButtonElement>("#theme-toggle");
if (themeToggle) wireThemeToggle(themeToggle);
const motionToggle =
  document.querySelector<HTMLButtonElement>("#motion-toggle");
if (motionToggle) wireMotionToggle(motionToggle);
const debugToggle = document.querySelector<HTMLButtonElement>("#debug-toggle");
if (debugToggle) wireDebugToggle(debugToggle);
const menuToggle = document.querySelector<HTMLButtonElement>("#menu-toggle");
const headerMenu = document.querySelector<HTMLElement>("#header-menu");
if (menuToggle && headerMenu) wireHeaderMenu(menuToggle, headerMenu);

wireCopyButtons();
wireGallery();
wirePlayground();
wireHero();
wireDeck();
wireExplainer();
wireStory();
wireUi();
wireCoverflow();
wirePlayer();
wireProof();

// Declarative surface last: scan() wires the story scene's
// data-animin-* markup (§4.4).
scan();

// Early-click replay (issue #59): clicks buffered by the inline script
// in index.html — those that landed before this bundle wired the
// buttons — are replayed now that every listener exists. After this,
// the ready flag stops the buffer collecting.
drainEarlyClicks();
