// Generate schema/animin.schema.json from src/types.ts (spec §14.2).
//
// Single source of truth: the TypeScript types generate the JSON Schema;
// nothing is hand-written twice. Run `pnpm schema` to regenerate,
// `pnpm schema:check` to fail when the checked-in file is stale (CI).
//
// Usage: node scripts/schema.mjs [--check]
//
// How it works: the TypeScript compiler API parses src/types.ts, walks
// the config interfaces (AnimationConfig, SequenceConfig, and everything
// they reference), and emits JSON Schema (draft 2020-12) with
// `additionalProperties: false` on every object — the typo trap from
// spec §3.5. Numeric constraints (duration 0–60000, iterations ≥ 1,
// keyframes ≥ 2, steps ≥ 1, threshold 0–1) live in CONSTRAINTS below:
// they are validation rules, not types, so the types cannot carry them.
//
// Two deliberate divergences from the spec §3.5 sketch, both documented:
// - The root is `anyOf: [AnimationConfig, SequenceConfig]`, not the
//   animation properties inlined: the schema must validate sequences
//   too. The sketch says so itself ("the full generated file adds the
//   SequenceConfig ... definitions").
// - Preset parameters (Rule E: `distance`, `scale`, `blur`, `gap`,
//   `angle`, `perspective`, `depth`, `softness`) are
//   emitted as properties of AnimationConfig (PRESET_PARAM_SCHEMAS),
//   and the `direction` enum also carries the preset edge values
//   (top/bottom/left/right). JSON Schema cannot express "distance is
//   only allowed for directional fade" without per-preset if/then; the schema is
//   therefore a necessary-but-not-sufficient check, and `validate()` is
//   authoritative for which parameter belongs to which preset.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES_PATH = join(ROOT, "src", "types.ts");
const SCHEMA_PATH = join(ROOT, "schema", "animin.schema.json");

const CONSTRAINTS = {
  "AnimationConfig.duration": { minimum: 0, maximum: 60000 },
  "AnimationConfig.delay": { minimum: 0, maximum: 60000 },
  "AnimationConfig.repeat": { exclusiveMinimum: 0 },
  "PrimitiveConfig.keyframes": { minItems: 2 },
  "SequenceConfig.steps": { minItems: 1 },
  "TriggerConfig.threshold": { minimum: 0, maximum: 1 },
  "TiltValue.x": { minimum: -180, maximum: 180 },
  "TiltValue.y": { minimum: -180, maximum: 180 },
  "TiltValue.perspective": { exclusiveMinimum: 0 },
  "TiltValue.depth": { minimum: -2000, maximum: 2000 },
  "MaskValue.softness": { minimum: 0, maximum: 1 },
  "MaskValue.at": { minimum: 0, maximum: 1 },
};

// Rule E preset parameters (spec §3.1) as schema properties.
const PRESET_PARAM_SCHEMAS = {
  distance: { type: ["number", "string"] },
  scale: { type: "number" },
  blur: { type: ["number", "string"] },
  gap: { type: ["number", "string"] },
  angle: { type: "number", minimum: -180, maximum: 180 },
  perspective: { type: "number", exclusiveMinimum: 0 },
  depth: { type: "number", minimum: -2000, maximum: 2000 },
  softness: { type: "number", minimum: 0, maximum: 1 },
};
// `direction` is both the timing field and the wipe/fade Exit direction left distance 64 preset
// parameter (resolved by value at runtime, spec §8); the schema enum
// carries both value sets.
const DIRECTION_EDGE_VALUES = ["top", "bottom", "left", "right"];

const source = ts.createSourceFile(
  TYPES_PATH,
  readFileSync(TYPES_PATH, "utf8"),
  ts.ScriptTarget.Latest,
  true,
);

const interfaces = new Map();
const aliases = new Map();
for (const st of source.statements) {
  if (ts.isInterfaceDeclaration(st)) interfaces.set(st.name.text, st);
  if (ts.isTypeAliasDeclaration(st)) aliases.set(st.name.text, st.type);
}

const defs = {};
const processing = new Set();

function ref(name) {
  if (!defs[name] && !processing.has(name)) {
    processing.add(name);
    defs[name] = interfaceSchema(name);
    processing.delete(name);
  }
  return { $ref: `#/$defs/${name}` };
}

function interfaceSchema(name) {
  const decl = interfaces.get(name);
  const properties = {};
  const required = [];
  for (const member of decl.members) {
    if (!ts.isPropertySignature(member)) continue; // index signatures: see below
    const prop = member.name.getText(source);
    const propName = prop.replace(/^["']|["']$/g, "");
    const schema = typeSchema(member.type);
    const key = `${name}.${propName}`;
    if (CONSTRAINTS[key]) Object.assign(schema, CONSTRAINTS[key]);
    if (name === "AnimationConfig" && propName === "direction" && schema.enum) {
      schema.enum = [...schema.enum, ...DIRECTION_EDGE_VALUES];
    }
    properties[propName] = schema;
    if (!member.questionToken) required.push(propName);
  }
  if (name === "AnimationConfig") {
    // Rule E parameters are plain fields on the config object; they are
    // not declared properties (the index signature covers them in TS),
    // so the generator adds them explicitly (see header note).
    Object.assign(properties, PRESET_PARAM_SCHEMAS);
  }
  const out = { type: "object", properties, additionalProperties: false };
  if (required.length > 0) out.required = required;
  return out;
}

function literalValue(node) {
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  return undefined;
}

function typeSchema(node) {
  if (node.kind === ts.SyntaxKind.StringKeyword) return { type: "string" };
  if (node.kind === ts.SyntaxKind.NumberKeyword) return { type: "number" };
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return { type: "boolean" };
  if (node.kind === ts.SyntaxKind.UnknownKeyword) return {};
  if (node.kind === ts.SyntaxKind.ParenthesizedType) return typeSchema(node.type);
  if (node.kind === ts.SyntaxKind.LiteralType) return { const: literalValue(node.literal) };
  if (node.kind === ts.SyntaxKind.ArrayType) return { type: "array", items: typeSchema(node.elementType) };
  if (node.kind === ts.SyntaxKind.TypeLiteral) {
    const properties = {};
    const required = [];
    for (const member of node.members) {
      if (!ts.isPropertySignature(member)) continue;
      const propName = member.name.getText(source).replace(/^["']|["']$/g, "");
      properties[propName] = typeSchema(member.type);
      if (!member.questionToken) required.push(propName);
    }
    const out = { type: "object", properties, additionalProperties: false };
    if (required.length > 0) out.required = required;
    return out;
  }
  if (node.kind === ts.SyntaxKind.IntersectionType) {
    // (string & {}) — the registered-name escape hatch: plain string.
    if (node.types.some((t) => t.kind === ts.SyntaxKind.StringKeyword)) {
      return { type: "string" };
    }
    return { anyOf: node.types.map(typeSchema) };
  }
  if (node.kind === ts.SyntaxKind.TypeReference) {
    const name = node.typeName.getText(source);
    if (name === "Array" && node.typeArguments?.length === 1) {
      return { type: "array", items: typeSchema(node.typeArguments[0]) };
    }
    if (interfaces.has(name)) return ref(name);
    if (aliases.has(name)) return typeSchema(aliases.get(name));
    return {};
  }
  if (node.kind === ts.SyntaxKind.UnionType) return unionSchema(node.types);
  return {};
}

function unionSchema(members) {
  const schemas = members.map(typeSchema);
  const consts = [];
  let plainString = false;
  let allPlainTypes = true;
  const plainTypes = [];
  for (const s of schemas) {
    if ("const" in s && typeof s.const === "string") {
      consts.push(s.const);
    } else if ("const" in s && typeof s.const === "number") {
      consts.push(s.const);
    } else if (Object.keys(s).length === 1 && s.type === "string") {
      plainString = true;
    } else if (Object.keys(s).length === 1 && typeof s.type === "string") {
      plainTypes.push(s.type);
    } else {
      allPlainTypes = false;
    }
  }
  if (consts.length > 0 && plainTypes.length === 0 && !plainString) {
    // All string/number literals: an enum.
    const type = typeof consts[0] === "string" ? "string" : "number";
    return { type, enum: consts };
  }
  if (plainString && consts.length > 0 && plainTypes.length === 0) {
    // "fade" | ... | (string & {}): string with a known enum.
    return { type: "string", enum: consts };
  }
  if (allPlainTypes && consts.length === 0 && !plainString) {
    return { type: plainTypes };
  }
  if (allPlainTypes && consts.length === 0 && plainString) {
    return { type: ["string", ...plainTypes] };
  }
  return { anyOf: schemas };
}

ref("AnimationConfig");
ref("SequenceConfig");

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://github.com/samirdamle/animin/schema/animin.schema.json",
  title: "Animin animation config",
  description:
    "Validates an AnimationConfig or a SequenceConfig (spec §3). Generated from src/types.ts — do not edit by hand; run `pnpm schema`.",
  anyOf: [{ $ref: "#/$defs/AnimationConfig" }, { $ref: "#/$defs/SequenceConfig" }],
  $defs: defs,
};

const text = JSON.stringify(schema, null, 2) + "\n";

if (process.argv.includes("--check")) {
  if (!existsSync(SCHEMA_PATH) || readFileSync(SCHEMA_PATH, "utf8") !== text) {
    console.error(
      "schema/animin.schema.json is stale — run `pnpm schema` to regenerate it from src/types.ts.",
    );
    process.exit(1);
  }
  console.log("schema/animin.schema.json is up to date.");
} else {
  mkdirSync(dirname(SCHEMA_PATH), { recursive: true });
  writeFileSync(SCHEMA_PATH, text);
  console.log(`wrote ${SCHEMA_PATH}`);
}
