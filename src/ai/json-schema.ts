import { z } from "zod";

/**
 * Converts a Zod schema to the JSON Schema sent as Gemini's
 * `responseJsonSchema`: the SHAPE only (types, properties, required fields,
 * enums, nullability).
 *
 * Gemini compiles the schema into a decoding constraint and rejects it with
 * 400 INVALID_ARGUMENT "The specified schema produces a constraint that has
 * too many states for serving" when it carries array length limits
 * (especially nested), numeric minimum/maximum bounds, or string formats.
 * Our planning schemas hit that limit (confirmed against gemini-3.8-flash on
 * 2026-12-03), so those keywords are deliberately NOT sent.
 *
 * Nothing is weakened: every response is parsed with the original Zod
 * schema, which still enforces all lengths, counts, ranges, integer-ness and
 * date formats. A response that breaks one is rejected as malformed.
 */
const SHAPE_KEYWORDS = new Set([
  "$id",
  "$defs",
  "$ref",
  "$anchor",
  "type",
  "title",
  "description",
  "enum",
  "items",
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
    if (!SHAPE_KEYWORDS.has(key)) continue;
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
