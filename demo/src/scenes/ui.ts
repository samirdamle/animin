// Scene F — UI micro-interactions (demo spec §4.6).
//
// Precise at 200 ms, not only at 600 ms. The button lift and card rise
// use explicit translate-only effects, NOT the fade-up preset — the
// spec's §4.6 config spells `{ preset: "fade-up", distance: 2, ...,
// trigger: { type: "hover" } }`, but a hover-triggered animation is
// created paused at time 0 with fill "both", so the button would show
// its from-state (opacity 0) at rest — invisible until hovered. The
// prose locks the MOTION (translate y −2, 200 ms, smooth, reverses on
// leave); the config spelling is wrong for hover. The translate-only
// effects have a from-state of y 0, so the controls sit naturally at
// rest. Flagged in the PR body; the spec needs a §4.6 amendment.
//
// Every hover lift also has a focus twin (§5.5: no hover-only
// information): the same translate effect with `trigger: { type:
// "focus" }`. The two animations agree on the end state, so whichever
// holds the lift, the button sits at −2 while hovered or focused.

import { animin, type AnimationConfig } from "@samirdamle/animin";
import { motionConfig, showConfig } from "../chrome";

/** The configs this scene runs (also shown in "View config"). */
export const UI_CONFIGS: {
  button: AnimationConfig;
  card: AnimationConfig;
  toggle: AnimationConfig;
  press: AnimationConfig;
  toastEnter: AnimationConfig;
  toastExit: AnimationConfig;
  spinner: AnimationConfig;
} = {
  button: {
    effects: [{ name: "translate", from: { y: 0 }, to: { y: -2 } }],
    duration: 200,
    trigger: { type: "hover" },
  },
  card: {
    effects: [{ name: "translate", from: { y: 0 }, to: { y: -4 } }],
    duration: 200,
    trigger: { type: "hover" },
  },
  toggle: {
    effects: [{ name: "translate", from: { x: 0 }, to: { x: 16 } }],
    duration: 200,
  },
  press: {
    effects: [{ name: "scale", from: 1, to: 0.98 }],
    duration: 100,
    trigger: { type: "manual" },
  },
  toastEnter: { preset: "fade-down", duration: 400 },
  toastExit: { preset: "rise-out", mode: "out", duration: 400 },
  spinner: {
    preset: "spin",
    duration: 1000,
    easing: "linear",
    iterations: "infinite",
  },
};

function wireLift(
  selector: string,
  config: AnimationConfig,
): void {
  // Hover + focus twins (see the module header).
  animin(selector, { ...config, ...motionConfig() });
  animin(selector, {
    ...config,
    trigger: { type: "focus" },
    ...motionConfig(),
  });
}

export function wireUi(root: ParentNode = document): void {
  showConfig("#ui-config", UI_CONFIGS);

  wireLift("#ui-button", UI_CONFIGS.button);
  wireLift("#ui-card", UI_CONFIGS.card);

  // Press scales to 0.98 while held (pointer only — keyboard users get
  // the focus lift instead; see the module header).
  const button = root.querySelector<HTMLElement>("#ui-button");
  if (button) {
    const press = animin(button, {
      ...UI_CONFIGS.press,
      ...motionConfig(),
    });
    button.addEventListener("pointerdown", () => press.play());
    const release = (): void => press.reverse();
    button.addEventListener("pointerup", release);
    button.addEventListener("pointerleave", release);
    button.addEventListener("pointercancel", release);
  }

  // Toggle: the knob slides on click; a real aria-pressed toggle.
  const toggle = root.querySelector<HTMLButtonElement>("#ui-toggle");
  const knob = root.querySelector<HTMLElement>("#ui-knob");
  if (toggle && knob) {
    const slide = animin(knob, {
      ...UI_CONFIGS.toggle,
      trigger: { type: "manual" },
      ...motionConfig(),
    });
    toggle.addEventListener("click", () => {
      const pressed = toggle.getAttribute("aria-pressed") !== "true";
      toggle.setAttribute("aria-pressed", String(pressed));
      if (pressed) slide.play();
      else slide.reverse();
    });
  }

  // Toast: enters with fade-down, exits with rise-out after 3 s or on
  // dismiss. The interrupt toggle picks what a second trigger does to
  // a showing toast: cancel it, or finish it first.
  const toast = root.querySelector<HTMLElement>("#ui-toast");
  const trigger = root.querySelector<HTMLButtonElement>("#ui-toast-trigger");
  const dismiss = root.querySelector<HTMLButtonElement>("#ui-toast-dismiss");
  if (toast && trigger && dismiss) {
    let current: Animation | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let generation = 0;
    const interruptMode = (): "cancel" | "finish" => {
      const checked = root.querySelector<HTMLInputElement>(
        'input[name="ui-interrupt"]:checked',
      );
      return checked?.value === "finish" ? "finish" : "cancel";
    };
    const hide = (): void => {
      const gen = generation;
      current = animin(toast, { ...UI_CONFIGS.toastExit, ...motionConfig() });
      current.addEventListener("finish", () => {
        if (gen === generation) {
          toast.hidden = true;
          dismiss.hidden = true;
        }
      });
    };
    const show = (): void => {
      generation++;
      if (timer !== null) window.clearTimeout(timer);
      if (current !== null) {
        if (interruptMode() === "finish") current.finish();
        else current.cancel();
      }
      toast.hidden = false;
      dismiss.hidden = false;
      current = animin(toast, { ...UI_CONFIGS.toastEnter, ...motionConfig() });
      timer = window.setTimeout(hide, 3000);
    };
    trigger.addEventListener("click", show);
    dismiss.addEventListener("click", () => {
      if (timer !== null) window.clearTimeout(timer);
      hide();
    });
  }

  // Spinner: the one honest loop (the motion IS the content). Under
  // reduced motion it renders statically per the §12 default — and
  // flipping the header toggle re-creates it, so the toggle is visible
  // on the spinner too (the toggle affects the next run, §6.5, and a
  // spinner's next run never comes on its own).
  const spinner = root.querySelector<HTMLElement>("#ui-spinner");
  if (spinner) {
    let spin: Animation | null = null;
    const startSpinner = (): void => {
      spin?.cancel();
      spin = animin(spinner, { ...UI_CONFIGS.spinner, ...motionConfig() });
    };
    startSpinner();
    root
      .querySelector("#motion-toggle")
      ?.addEventListener("click", startSpinner);
  }
}
