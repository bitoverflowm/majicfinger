/**
 * Strict JSON Schema subset used by capability input/output records.
 * Rejects unknown properties when additionalProperties is false.
 */

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "integer";
  return typeof value;
}

function fail(path, message) {
  const err = new Error(`${path}: ${message}`);
  err.code = "SCHEMA_INVALID";
  err.path = path;
  throw err;
}

function matchesType(expected, value) {
  const actual = typeOf(value);
  if (expected === "number") return actual === "number" || actual === "integer";
  if (expected === "integer") return actual === "integer";
  return actual === expected;
}

export function validateJsonSchema(schema, value, path = "args") {
  if (!schema || typeof schema !== "object") fail(path, "schema missing");

  if (schema.enum && !schema.enum.includes(value)) {
    fail(path, `must be one of ${schema.enum.join(", ")}`);
  }

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => (t === "null" ? value === null : matchesType(t, value)))) {
      fail(path, `expected ${types.join("|")}`);
    }
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail(path, "must be finite");
    if (schema.minimum != null && value < schema.minimum) fail(path, `minimum ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) fail(path, `maximum ${schema.maximum}`);
  }

  if (typeof value === "string") {
    if (schema.minLength != null && value.length < schema.minLength) {
      fail(path, `minLength ${schema.minLength}`);
    }
    if (schema.maxLength != null && value.length > schema.maxLength) {
      fail(path, `maxLength ${schema.maxLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      fail(path, "pattern mismatch");
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) fail(path, "too few items");
    if (schema.maxItems != null && value.length > schema.maxItems) fail(path, "too many items");
    if (schema.items) {
      value.forEach((item, i) => validateJsonSchema(schema.items, item, `${path}[${i}]`));
    }
  }

  if (value && typeof value === "object" && !Array.isArray(value) && (schema.type === "object" || schema.properties)) {
    const props = schema.properties || {};
    const required = schema.required || [];
    for (const key of required) {
      if (!(key in value)) fail(`${path}.${key}`, "required");
    }
    for (const [key, child] of Object.entries(value)) {
      if (props[key]) {
        validateJsonSchema(props[key], child, `${path}.${key}`);
      } else if (schema.additionalProperties === false) {
        fail(`${path}.${key}`, "unknown property");
      } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
        validateJsonSchema(schema.additionalProperties, child, `${path}.${key}`);
      }
    }
  }

  return value;
}

export function parseCapabilityArgs(capability, args) {
  const schema = capability.inputSchema || { type: "object", additionalProperties: false, properties: {} };
  return validateJsonSchema(schema, args ?? {}, "args");
}
