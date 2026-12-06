import {
  attributeScope,
  attributeUleb,
  attributeVendor,
  concatenateAttributeBytes,
} from "./elfAttributes.fixture.js";
/** Independent GNU OAv1 serializer, including the compound compatibility value. */
export const gnuAttributeSection = (
  payload: Uint8Array,
  little = true,
): Uint8Array =>
  concatenateAttributeBytes(
    Uint8Array.of(65),
    attributeVendor("gnu", attributeScope(1n, payload, little), little),
  );
export const gnuCompatibility = (flag: bigint, vendor: string): Uint8Array =>
  concatenateAttributeBytes(
    attributeUleb(32n),
    attributeUleb(flag),
    new TextEncoder().encode(vendor),
    Uint8Array.of(0),
  );
