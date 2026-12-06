import {
  concatenateAttributeBytes,
  attributeVendor,
  attributeScope,
} from "./elfAttributes.fixture.js";

export const attributeSection = (
  payload: Uint8Array,
  little = true,
): Uint8Array =>
  concatenateAttributeBytes(
    Uint8Array.of(65),
    attributeVendor("riscv", attributeScope(1n, payload, little), little),
  );
