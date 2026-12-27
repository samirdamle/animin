// Tests for schema/animin.schema.json — spec §14.2.
// The file is generated from src/types.ts by scripts/schema.mjs; these
// tests pin the invariants the generator must hold, and the staleness
// check proves the checked-in file matches the types.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PRESET_NAMES } from "../src/preset-meta";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(join(ROOT, "schema", "animin.schema.json"), "utf8"));

function walkObjects(node: unknown, visit: (o: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walkObjects(item, visit);
  } else if (node && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (record.type === "object" || record.properties) visit(record);
    for (const value of Object.values(record)) walkObjects(value, visit);
  }
}

describe("schema invariants", () => {
  it("validates AnimationConfig or SequenceConfig at the root", () => {
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.anyOf).toEqual([
      { $ref: "#/$defs/AnimationConfig" },
      { $ref: "#/$defs/SequenceConfig" },
    ]);
  });

  it("defines every config interface", () => {
    expect(Object.keys(schema.$defs).sort()).toEqual([
      "AnimationConfig",
      "ClipPathValue",
      "FilterValue",
      "KeyframeEntry",
      "MaskValue",
      "PrimitiveConfig",
      "ScaleValue",
      "SequenceConfig",
      "StaggerConfig",
      "Step",
      "TiltValue",
      "TranslateValue",
      "TriggerConfig",
    ]);
  });

  it("sets additionalProperties: false on every object", () => {
    const offenders: string[] = [];
    walkObjects(schema, (o) => {
      if (o.additionalProperties !== false) offenders.push(JSON.stringify(o));
    });
    expect(offenders).toEqual([]);
  });

  it("carries the full 17-preset enum", () => {
    const preset = schema.$defs.AnimationConfig.properties.preset;
    expect(preset.type).toBe("string");
    expect([...preset.enum].sort()).toEqual([...PRESET_NAMES].sort());
    expect(preset.enum).toHaveLength(17);
  });

  it("carries the numeric constraints", () => {
    const anim = schema.$defs.AnimationConfig.properties;
    expect(anim.duration).toEqual(expect.objectContaining({ minimum: 0, maximum: 60000 }));
    expect(anim.delay).toEqual(expect.objectContaining({ minimum: 0, maximum: 60000 }));
    expect(anim.repeat).toEqual(expect.objectContaining({ exclusiveMinimum: 0 }));
    expect(schema.$defs.PrimitiveConfig.properties.keyframes).toEqual(
      expect.objectContaining({ minItems: 2 }),
    );
    expect(schema.$defs.SequenceConfig.properties.steps).toEqual(
      expect.objectContaining({ minItems: 1 }),
    );
    expect(schema.$defs.TriggerConfig.properties.threshold).toEqual(
      expect.objectContaining({ minimum: 0, maximum: 1 }),
    );
    const tilt = schema.$defs.TiltValue.properties;
    expect(tilt.x).toEqual(expect.objectContaining({ minimum: -180, maximum: 180 }));
    expect(tilt.y).toEqual(expect.objectContaining({ minimum: -180, maximum: 180 }));
    expect(tilt.perspective).toEqual(expect.objectContaining({ exclusiveMinimum: 0 }));
    expect(tilt.depth).toEqual(expect.objectContaining({ minimum: -2000, maximum: 2000 }));
  });

  it("exposes the Rule E preset parameters", () => {
    const anim = schema.$defs.AnimationConfig.properties;
    expect(Object.keys(anim)).toEqual(
      expect.arrayContaining(["distance", "scale", "blur", "gap"]),
    );
    expect(anim.direction.enum).toEqual(
      expect.arrayContaining(["top", "bottom", "left", "right"]),
    );
  });

  it("is not stale: regenerating it changes nothing", () => {
    // execFileSync throws (and fails the test) when --check exits non-zero.
    execFileSync("node", ["scripts/schema.mjs", "--check"], { cwd: ROOT, stdio: "pipe" });
  });
});
