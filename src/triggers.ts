// Animin — triggers (spec §6).
//
// Wiring only: this module knows how each trigger type listens, and
// nothing about keyframes or playback. The caller (animin() /
// sequence()) supplies the actions — fire / reverse / reset / cancel —
// and this module calls them when the trigger's condition holds.
//
// The seven types (§6): load, in-view, hover, focus, click, event,
// manual. `load` and `manual` need no wiring: load plays as soon as
// animin()/sequence() is called, manual only when the caller starts
// it. Everything else returns a handle; disconnect() removes every
// listener/observer it added (idempotent).
//
// Size note (spec §13): one switch, one observer, four tiny listener
// pairs — the seven types share the same three actions, so no
// per-type code beyond the wiring itself.

import { PRESET_META } from "./preset-meta";
import type { AnimationConfig, TriggerConfig } from "./types";
import { ANIMATION_FIELDS, validate } from "./validate";

/** What a trigger drives: the animation (or timeline) it starts. */
export interface TriggerActions {
  /** Start — or, for click/event, restart — applying the interrupt rule. */
  fire(overrides?: unknown): void;
  /** Reverse playback (hover/focus leave). No-op if never started. */
  reverse(): void;
  /** Return to the `from` state without playing (in-view once:false exit). */
  reset(): void;
  /** Cancel the animation (in-view target removal, §6). */
  cancel(): void;
}

/** A wired trigger; disconnect() removes every listener/observer. */
export interface TriggerHandle {
  disconnect(): void;
}

const nullHandle: TriggerHandle = { disconnect() {} };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function warnDropped(dropped: string[]): void {
  console.warn(
    `Animin: ignoring invalid config overrides from event: ${dropped.join(", ")}.`,
  );
}

/**
 * Merge `event.detail.animin` overrides into the base config for one
 * run only (spec §6, `event`). Untrusted input: keys that are not
 * config fields (or the effective preset's parameters) are dropped
 * with one `console.warn`; so are keys whose values fail validation —
 * the merged config is validated and any override key it implicates
 * is dropped and re-checked. `trigger` / `target` / `steps` can never
 * be overridden per-run. Returns the base config unchanged when there
 * is nothing usable to merge.
 */
export function mergeEventOverrides(
  base: AnimationConfig,
  raw: unknown,
): AnimationConfig {
  if (!isRecord(raw)) return base;
  const effectivePreset =
    typeof raw.preset === "string" ? raw.preset : base.preset;
  const paramNames =
    effectivePreset !== undefined
      ? Object.keys(PRESET_META[effectivePreset]?.[2] ?? {})
      : [];
  const dropped: string[] = [];
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (
      k === "trigger" ||
      k === "target" ||
      k === "steps" ||
      (!ANIMATION_FIELDS.includes(k) && !paramNames.includes(k))
    ) {
      dropped.push(k);
      continue;
    }
    kept[k] = v;
  }
  const keys = Object.keys(kept);
  if (keys.length === 0) {
    if (dropped.length > 0) warnDropped(dropped);
    return base;
  }
  const merged = { ...base, ...kept };
  const check = validate(merged);
  if (check.valid) {
    if (dropped.length > 0) warnDropped(dropped);
    return merged;
  }
  // The merged config failed: drop the override keys the errors
  // implicate and re-check once, rebuilding from the base so a
  // dropped key never removes the base's own value for it. Anything
  // else means the overrides are unusable, so fall back to the base
  // config.
  const bad = new Set<string>();
  for (const e of check.errors) {
    const top = e.field.split(/[.\[]/)[0] ?? "";
    if (top !== "" && top in kept) bad.add(top);
  }
  const survived = keys.filter((k) => !bad.has(k));
  if (bad.size === 0 || survived.length === 0) {
    console.warn(
      "Animin: ignoring event config overrides that failed validation.",
    );
    return base;
  }
  const retried = {
    ...base,
    ...Object.fromEntries(survived.map((k) => [k, kept[k]])),
  };
  if (!validate(retried).valid) {
    console.warn(
      "Animin: ignoring event config overrides that failed validation.",
    );
    return base;
  }
  dropped.push(...bad);
  if (dropped.length > 0) warnDropped(dropped);
  return retried;
}

/**
 * Wire one trigger to its actions (spec §6). `load` and `manual`
 * need no wiring and return a no-op handle. Every other type
 * attaches its listener/observer to `el` (`event` with
 * `target: "document"` attaches to `document` instead).
 */
export function wireTrigger(
  el: Element,
  trigger: TriggerConfig,
  actions: TriggerActions,
): TriggerHandle {
  switch (trigger.type) {
    case "load":
    case "manual":
      return nullHandle;
    case "in-view": {
      const threshold = trigger.threshold ?? 0.2;
      const rootMargin = trigger.rootMargin ?? "0px";
      const once = trigger.once ?? true;
      if (typeof IntersectionObserver === "undefined") {
        // No observer available (old browser, jsdom): §6 does not
        // define this case, so degrade like the §9.4 no-WAAPI
        // fallback — play immediately, with a warning, rather than
        // wiring a trigger that can never fire.
        console.warn(
          "Animin: IntersectionObserver is not available; playing the in-view animation immediately.",
        );
        actions.fire();
        return nullHandle;
      }
      let fired = false;
      const obs = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.target.isConnected) {
            // Target removed before it ran (§6): cancel, disconnect.
            obs.disconnect();
            actions.cancel();
            return;
          }
          if (entry.isIntersecting) {
            if (once && fired) continue;
            fired = true;
            actions.fire();
            if (once) obs.disconnect();
          } else if (!once && fired) {
            // Out of view again: back to the `from` state (§6). The
            // `fired` guard keeps the initial below-the-fold entry
            // from resetting an animation that never started.
            actions.reset();
            fired = false;
          }
        }
      }, { threshold, rootMargin });
      obs.observe(el);
      return { disconnect: () => obs.disconnect() };
    }
    case "hover":
    case "focus": {
      const rev = trigger.reverse ?? true;
      const enter = trigger.type === "hover" ? "pointerenter" : "focus";
      const leave = trigger.type === "hover" ? "pointerleave" : "blur";
      const onEnter = () => actions.fire();
      const onLeave = () => {
        if (rev) actions.reverse();
      };
      el.addEventListener(enter, onEnter);
      el.addEventListener(leave, onLeave);
      return {
        disconnect: () => {
          el.removeEventListener(enter, onEnter);
          el.removeEventListener(leave, onLeave);
        },
      };
    }
    case "click": {
      const onClick = () => actions.fire();
      el.addEventListener("click", onClick);
      return { disconnect: () => el.removeEventListener("click", onClick) };
    }
    case "event": {
      const name = trigger.name as string; // required — validated (§6)
      const tgt =
        trigger.target === "document" && typeof document !== "undefined"
          ? document
          : el;
      const onEvent = (ev: Event) => {
        const raw = (ev as CustomEvent).detail?.animin;
        actions.fire(raw === undefined ? undefined : raw);
      };
      tgt.addEventListener(name, onEvent);
      return { disconnect: () => tgt.removeEventListener(name, onEvent) };
    }
  }
}
