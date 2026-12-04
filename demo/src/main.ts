// Demo entry (demo spec §7.1, §7.2). Minimal at D1: the shell page has
// no motion wiring yet (that is D2+). This import exists to prove the
// demo consumes the library exactly as a user would — by name, through
// the package's own exports map (self-reference). A demo that imports
// `../src/` directly is forbidden.
import { VERSION } from "@samirdamle/animin";

document.documentElement.dataset.animinVersion = VERSION;
