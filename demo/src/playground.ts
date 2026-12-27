// Playground (demo spec §3.4, §6.2; step D4).
//
// Edit the config, run it, watch the preview, copy either spelling.
// Run validates with the library's own validate() — invalid input
// renders each error as `AniminError: <field>: <problem>. <fix>.` and
// the preview does not move. Reset cancels the running animation.
//
// configToAttributes() is the inverse of the library's parseAttributes()
// (src/scan.ts): preset -> data-animin, scalars -> data-animin-<kebab>,
// trigger params fold in, stagger -> data-animin-stagger(-from),
// effects -> data-animin="custom" + data-animin-effects JSON.

import {
  animin,
  validate,
  type AnimationConfig,
  type StaggerConfig,
} from "@samirdamle/animin";
import { copyText, motionConfig } from "./chrome";

const kebab = (field: string): string =>
  field.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Scalar config fields, in the order they are emitted. */
const SCALAR_FIELDS = [
  "duration",
  "easing",
  "delay",
  "distance",
  "direction",
  "repeat",
  "swing",
  "mode",
  "fill",
  "reducedMotion",
  "origin",
] as const;

/** Trigger params, in the order they are emitted. */
const TRIGGER_PARAMS = [
  "threshold",
  "rootMargin",
  "once",
  "reverse",
  "name",
  "target",
] as const;

type PlaygroundConfig = AnimationConfig & { stagger?: StaggerConfig };

function attrValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

/**
 * A config -> its declarative spelling (§10.2). Pure and total: every
 * field the config carries appears once, in a fixed order, so the
 * output is stable and round-trips through parseAttributes().
 */
export function configToAttributes(config: PlaygroundConfig): string {
  const attrs: string[] = [];
  const effects = config.effects;
  if (Array.isArray(effects) && effects.length > 0) {
    // A custom-effects config has no preset name to spell — "custom"
    // is the escape hatch, and the effects ride as JSON.
    attrs.push(`data-animin="custom"`);
    attrs.push(`data-animin-effects='${JSON.stringify(effects)}'`);
  } else if (config.preset !== undefined) {
    attrs.push(`data-animin="${config.preset}"`);
  }
  for (const field of SCALAR_FIELDS) {
    const value = (config as Record<string, unknown>)[field];
    if (value !== undefined) {
      attrs.push(`data-animin-${kebab(field)}="${attrValue(value)}"`);
    }
  }
  const trigger = config.trigger;
  if (typeof trigger === "string") {
    attrs.push(`data-animin-trigger="${trigger}"`);
  } else if (trigger !== undefined && trigger !== null) {
    const t = trigger as unknown as Record<string, unknown>;
    if (t.type !== undefined) {
      attrs.push(`data-animin-trigger="${attrValue(t.type)}"`);
    }
    for (const param of TRIGGER_PARAMS) {
      if (t[param] !== undefined) {
        attrs.push(`data-animin-${kebab(param)}="${attrValue(t[param])}"`);
      }
    }
  }
  if (config.stagger !== undefined) {
    if (config.stagger.gap !== undefined) {
      attrs.push(`data-animin-stagger="${attrValue(config.stagger.gap)}"`);
    }
    if (config.stagger.from !== undefined) {
      attrs.push(`data-animin-stagger-from="${config.stagger.from}"`);
    }
  }
  return attrs.join(" ");
}

/** Parse the editor text. Returns the config, or the error to show. */
export function parseEditor(text: string): { config: AnimationConfig } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      error: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Invalid JSON: the config must be an object, not an array or a bare value." };
  }
  const check = validate(parsed as AnimationConfig);
  if (!check.valid) {
    return { error: check.errors.map((e) => String(e)).join("\n") };
  }
  return { config: parsed as AnimationConfig };
}

export function wirePlayground(root: ParentNode = document): void {
  const editor = root.querySelector<HTMLTextAreaElement>("#pg-editor");
  const run = root.querySelector<HTMLButtonElement>("#pg-run");
  const reset = root.querySelector<HTMLButtonElement>("#pg-reset");
  const preview = root.querySelector<HTMLElement>("#pg-preview");
  const errorEl = root.querySelector<HTMLElement>("#pg-error");
  const copyJson = root.querySelector<HTMLButtonElement>("#pg-copy-json");
  const copyAttrs = root.querySelector<HTMLButtonElement>("#pg-copy-attrs");
  const customNote = root.querySelector<HTMLElement>("#pg-custom-note");
  if (!editor || !run || !reset || !preview || !errorEl || !copyJson || !copyAttrs) return;

  let current: Animation | null = null;
  const showError = (message: string): void => {
    errorEl.textContent = message;
    errorEl.hidden = false;
  };
  const clearError = (): void => {
    errorEl.textContent = "";
    errorEl.hidden = true;
  };
  // Custom effects spell as data-animin="custom" (§3.4) — the note
  // says the JS API is the recommended path for them.
  const updateCustomNote = (config: AnimationConfig): void => {
    if (customNote) {
      customNote.hidden = !(
        Array.isArray(config.effects) && config.effects.length > 0
      );
    }
  };

  run.addEventListener("click", () => {
    const parsed = parseEditor(editor.value);
    if ("error" in parsed) {
      // Invalid input: say so, and the preview does not move.
      showError(parsed.error);
      return;
    }
    clearError();
    updateCustomNote(parsed.config);
    current?.cancel();
    current = animin(preview, { ...parsed.config, ...motionConfig() });
  });

  reset.addEventListener("click", () => {
    current?.cancel();
    current = null;
    clearError();
    if (customNote) customNote.hidden = true;
  });

  copyJson.addEventListener("click", () => {
    void copyText(editor.value, copyJson);
  });

  copyAttrs.addEventListener("click", () => {
    const parsed = parseEditor(editor.value);
    if ("error" in parsed) {
      showError(parsed.error);
      return;
    }
    clearError();
    updateCustomNote(parsed.config);
    void copyText(configToAttributes(parsed.config), copyAttrs);
  });
}
