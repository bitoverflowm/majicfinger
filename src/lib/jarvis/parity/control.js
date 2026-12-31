import { fingerprintSchema } from "./fingerprint.js";

/**
 * @param {object} partial
 * @returns {object}
 */
export function productControl(partial) {
  if (!partial?.id) throw new Error("product control requires an id");
  if (!partial.source) throw new Error(`product control ${partial.id} requires a source`);
  const schema = partial.schema ?? { id: partial.id };
  const productStatus = partial.productStatus || "product_present";
  if (
    (productStatus === "unavailable" || productStatus === "permission_gated") &&
    !partial.unavailableReason
  ) {
    throw new Error(`control ${partial.id} is ${productStatus} without an explicit reason`);
  }
  return {
    id: partial.id,
    family: partial.family,
    kind: partial.kind,
    humanAction: partial.humanAction,
    source: partial.source,
    productStatus,
    unavailableReason: partial.unavailableReason,
    schema,
    fingerprint: fingerprintSchema(schema),
  };
}
