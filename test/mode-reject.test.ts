// @vitest-environment jsdom
// #120: `mode` on direction-neutral presets (natural null) rejects
// instead of silently ignoring — one validation point in validate(),
// so JS config, data-animin-mode, and string ent/ext all fail the
// same way. Directional presets and custom effects keep Rule M.
import { afterEach, describe, expect, it, vi } from "vitest";
import { AniminError } from "../src/errors";
import { animin, scan } from "../src/index";
import { PRESET_META, PRESET_NAMES } from "../src/preset-meta";
import { parseAttributes, parseSequenceString } from "../src/scan";
import { validate } from "../src/validate";
import "../src/presets/index";

const NEUTRAL = PRESET_NAMES.filter((n) => PRESET_META[n][0] === null);
const DIRECTIONAL = PRESET_NAMES.filter((n) => PRESET_META[n][0] !== null);
const MODES = ["enter", "exit"] as const;

afterEach(() => {
  document.body.innerHTML = "";
  document.querySelector("style[data-animin]")?.remove();
  vi.restoreAllMocks();
});

function el(html: string): Element {
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  const node = wrap.firstElementChild!;
  document.body.appendChild(node);
  return node;
}

describe("mode reject on direction-neutral presets (#120)", () => {
  it("the neutral set is exactly the ten natural-null presets", () => {
    expect(NEUTRAL).toEqual([
      "pulse", "shake", "bounce", "wiggle", "heartbeat",
      "float", "spin", "marquee", "ken-burns", "assemble",
    ]);
    expect(DIRECTIONAL).toHaveLength(7);
  });

  it("JS config: every neutral preset × mode rejects with field/expected/fix", () => {
    for (const preset of NEUTRAL) {
      for (const mode of MODES) {
        const { valid, errors } = validate({ preset, mode });
        expect(valid, `${preset} ${mode}`).toBe(false);
        expect(errors).toHaveLength(1);
        const err = errors[0];
        expect(err).toBeInstanceOf(AniminError);
        expect(err.code).toBe("ANIMIN_INVALID_CONFIG");
        expect(err.field).toBe("mode");
        expect(err.received).toBe(mode);
        expect(err.expected).toBe(
          `no mode ("${preset}" is direction-neutral)`,
        );
        expect(err.fix).toBe("Remove mode.");
        expect(err.message).toBe(
          `mode: expected no mode ("${preset}" is direction-neutral), ` +
            `got "${mode}". Remove mode.`,
        );
      }
    }
  });

  it("JS config: neutral presets without mode still validate", () => {
    for (const preset of NEUTRAL) {
      expect(validate({ preset }).valid, preset).toBe(true);
    }
  });

  it("directional presets accept both modes (Rule M unchanged)", () => {
    for (const preset of DIRECTIONAL) {
      for (const mode of MODES) {
        expect(validate({ preset, mode }).valid, `${preset} ${mode}`).toBe(
          true,
        );
      }
    }
  });

  it("custom effects keep mode, including when effects win over a neutral preset (Rule A)", () => {
    const effects = [{ name: "opacity", from: 0, to: 1 }];
    for (const mode of MODES) {
      expect(validate({ effects, mode }).valid).toBe(true);
      expect(validate({ preset: "pulse", effects, mode }).valid).toBe(true);
    }
  });

  it("an invalid mode value on a neutral preset is one enum error, not two", () => {
    const { valid, errors } = validate({ preset: "pulse", mode: "sideways" });
    expect(valid).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0].expected).toBe('one of: "enter", "exit"');
  });

  it("nested sequence step names the full field path", () => {
    const { valid, errors } = validate({
      steps: [{ config: { preset: "spin", mode: "exit" } }],
    });
    expect(valid).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe("steps[0].config.mode");
    expect(errors[0].fix).toBe("Remove mode.");
  });

  it("animin() throws the AniminError instead of playing", () => {
    const node = el(`<div id="x"></div>`);
    let thrown: unknown;
    try {
      animin(node, { preset: "pulse", mode: "exit" });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(AniminError);
    expect((thrown as AniminError).field).toBe("mode");
  });

  it("attribute surface: data-animin-mode on every neutral preset rejects", () => {
    for (const preset of NEUTRAL) {
      for (const mode of MODES) {
        const node = el(
          `<div data-animin="${preset}" data-animin-mode="${mode}"></div>`,
        );
        const parsed = parseAttributes(node);
        expect(parsed.errors, `${preset} ${mode}`).toHaveLength(1);
        expect(parsed.errors[0].field).toBe("mode");
        expect(parsed.errors[0].expected).toContain("direction-neutral");
        node.remove();
      }
    }
  });

  it("attribute surface: scan() warns and leaves the element unwired", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const node = el(
      `<div data-animin="pulse" data-animin-mode="exit"></div>`,
    );
    scan(document);
    expect(node.hasAttribute("data-animin-wired")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("direction-neutral");
  });

  it("string surface: ent/ext on every neutral preset fails the whole string", () => {
    for (const preset of NEUTRAL) {
      for (const flag of ["ent", "ext"]) {
        const parsed = parseSequenceString(`${preset} ${flag}`);
        expect(parsed.config, `${preset} ${flag}`).toBeUndefined();
        expect(parsed.error).toContain("direction-neutral");
        expect(parsed.error).toContain("Remove mode.");
      }
    }
    // One bad term poisons the whole declaration — never half a sequence.
    const mixed = parseSequenceString("(fade dir:u + pulse ext) | fade ext");
    expect(mixed.config).toBeUndefined();
    expect(mixed.error).toContain("direction-neutral");
  });

  it("string surface: directional ent/ext still parse", () => {
    expect(parseSequenceString("fade dir:u ext").error).toBeUndefined();
    expect(parseSequenceString("fade ent").error).toBeUndefined();
  });

  it("class surface: .an-<neutral> has no mode input and still wires", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const node = el(`<div class="an-pulse"></div>`);
    scan(node);
    expect(warn).not.toHaveBeenCalled();
    expect(
      document.querySelector("style[data-animin]")?.textContent,
    ).toContain(".an-pulse");
  });
});
