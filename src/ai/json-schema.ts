import { z } from "zod";

/**
 * Converts a Zod schema to the JSON Schema subset Gemini documents for
 * `responseJsonSchema`: $id/$defs/$ref/$anchor, type, format, title,
 * description, enum, items, prefixItems, minItems, maxItems, minimum,
 * maximum, anyOf, oneOf, properties, additionalProperties, required.
 * Other keywords (string lengths, patterns, $schema...) are dropped here and
 * still enforced afterwards, because every response is parsed with the
 * original Zod schema.
 */
const SUPPORTED = new Set([
  "$id",
  "$defs",
  "$ref",
  "$anchor",
  "type",
  "format",
  "title",
  "description",
  "enum",
  "items",
  "prefixItems",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
  "oneOf",
  "properties",
  "additionalProperties",
  "required",
]);

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!SUPPORTED.has(key)) continue;
    if (key === "properties" || key === "$defs") {
      out[key] = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, strip(v)]));
    } else if (key === "const") {
      continue;
    } else {
      out[key] = strip(value);
    }
  }
  // Zod emits `const` for literals; express it as a single-value enum.
  const source = node as Record<string, unknown>;
  if ("const" in source && !("enum" in out)) out.enum = [source.const];
  return out;
}

export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return strip(z.toJSONSchema(schema, { target: "draft-2020-12", io: "output", unrepresentable: "any" })) as Record<
    string,
    unknown
  >;
}
