// Test-only WAAPI fake (spec §16: jsdom pins wiring, not paint).
//
// jsdom has no `Element.prototype.animate`, so playback tests install
// this stand-in: a minimal `Animation` that records every call, tracks
// `playState`, resolves `finished` on `finish()`, rejects it on
// `cancel()`, and dispatches the `cancel` / `finish` events the library
// listens to. It models the platform contract — it does not model
// timing: nothing advances unless a test calls a control method.

export class FakeAnimation extends EventTarget {
  playState: AnimationPlayState = "running";
  currentTime: number | null = 0;
  playbackRate = 1;
  finished: Promise<Animation>;
  readonly keyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  readonly target: Element;
  /** Models KeyframeEffect's read surface (#125 debug blocks read the
   *  live timing/keyframes through it). */
  readonly effect: {
    target: Element;
    getTiming: () => KeyframeAnimationOptions;
    getKeyframes: () => Keyframe[];
  };
  /** Control calls in order, e.g. ["pause", "play", "cancel"]. */
  calls: string[] = [];
  private _resolve!: (v: Animation) => void;
  private _reject!: (e: unknown) => void;

  constructor(
    target: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    super();
    this.target = target;
    this.keyframes = keyframes;
    this.options = options;
    this.effect = {
      target,
      getTiming: () => ({ ...options }),
      getKeyframes: () => keyframes,
    };
    this.finished = new Promise<Animation>((res, rej) => {
      this._resolve = res;
      this._reject = rej;
    });
    // A cancelled animation rejects `finished` — swallow it here so
    // the rejection is only observable through `Timeline.finished`.
    this.finished.catch(() => {});
  }

  play(): void {
    this.calls.push("play");
    if (this.playState === "idle" || this.playState === "finished") {
      this.currentTime = 0;
    }
    this.playState = "running";
  }

  pause(): void {
    this.calls.push("pause");
    // The platform flips a finished animation to "paused" on pause()
    // (hold time = end time) — verified in real Chromium. The fake
    // models that exactly: playState alone cannot tell a finished step
    // from an in-flight one, which is why `Timeline.play()` checks
    // currentTime against the step's end (#66).
    this.playState = "paused";
  }

  reverse(): void {
    this.calls.push("reverse");
    this.playState = "running";
  }

  cancel(): void {
    this.calls.push("cancel");
    this.playState = "idle";
    this.currentTime = null;
    this._reject(new DOMException("The animation was cancelled.", "AbortError"));
    this.dispatchEvent(new Event("cancel"));
  }

  finish(): void {
    this.calls.push("finish");
    this.playState = "finished";
    // The platform seeks to the end of the active interval on
    // finish() (delay + duration × iterations). `Timeline.play()`
    // keys its resume check off currentTime (#66), so the fake must
    // model this — a finished step with currentTime 0 would look
    // in-flight. Infinite iterations have no end; leave currentTime
    // alone (no test finishes an infinite animation).
    const it = this.options.iterations ?? 1;
    if (it !== Infinity) {
      const dur =
        typeof this.options.duration === "number" ? this.options.duration : 0;
      const delay =
        typeof this.options.delay === "number" ? this.options.delay : 0;
      this.currentTime = delay + dur * (typeof it === "number" ? it : 1);
    }
    this._resolve(this);
    this.dispatchEvent(new Event("finish"));
  }
}

/** Every `animate()` call since the last `resetWaapi()`. */
export const animateCalls: Array<{
  target: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  anim: FakeAnimation;
}> = [];

/** Install the fake as `Element.prototype.animate`. */
export function installWaapi(): void {
  Element.prototype.animate = function (
    this: Element,
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions,
  ): Animation {
    const anim = new FakeAnimation(
      this,
      keyframes as Keyframe[],
      (typeof options === "number" ? { duration: options } : options) as KeyframeAnimationOptions,
    );
    animateCalls.push({
      target: this,
      keyframes: anim.keyframes,
      options: anim.options,
      anim,
    });
    return anim as unknown as Animation;
  } as unknown as typeof Element.prototype.animate;
  // jsdom has no getAnimations; the gallery cancels a tile's whole
  // run through it (demo/src/gallery.ts), so the fake models the
  // platform call: the recorded animations whose target is the
  // element — or, with subtree, one of its descendants. Stale records
  // (cancelled / finished runs) are returned too, exactly as the
  // platform returns finished animations; callers filter by
  // playState.
  Element.prototype.getAnimations = function (
    this: Element,
    options?: GetAnimationsOptions,
  ): Animation[] {
    const targets = new Set<Element>([this]);
    if (options?.subtree) {
      for (const el of Array.from(this.querySelectorAll("*"))) {
        targets.add(el);
      }
    }
    return animateCalls
      .filter((c) => targets.has(c.target))
      .map((c) => c.anim as unknown as Animation);
  };
}

export function resetWaapi(): void {
  animateCalls.length = 0;
}

/** Remove the fake — the no-WAAPI fallback path (§9.4). */
export function uninstallWaapi(): void {
  delete (Element.prototype as unknown as Record<string, unknown>).animate;
  delete (Element.prototype as unknown as Record<string, unknown>)
    .getAnimations;
}
