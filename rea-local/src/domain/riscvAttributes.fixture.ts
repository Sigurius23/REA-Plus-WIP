/** Independent byte serializer for source-owned ELF attribute tests. */
export const concatenateAttributeBytes = (
  ...parts: readonly Uint8Array[]
): Uint8Array => {
  const result = new Uint8Array(
    parts.reduce((size, bytes) => size + bytes.length, 0),
  );
  let position = 0;
  for (const part of parts) {
    result.set(part, position);
    position += part.length;
  }
  return result;
};
export const attributeUleb = (input: bigint): Uint8Array => {
  const result: number[] = [];
  let value = input;
  do {
    const byte = Number(value & 127n);
    value >>= 7n;
    result.push(byte | (value > 0n ? 128 : 0));
  } while (value > 0n);
  return Uint8Array.from(result);
};
export const attributeString = (tag: bigint, value: string): Uint8Array =>
  concatenateAttributeBytes(
    attributeUleb(tag),
    new TextEncoder().encode(value),
    Uint8Array.of(0),
  );
export const attributeInteger = (tag: bigint, value: bigint): Uint8Array =>
  concatenateAttributeBytes(attributeUleb(tag), attributeUleb(value));
export const attributeScope = (
  tag: bigint,
  payload: Uint8Array,
  little = true,
): Uint8Array => {
  const encoded = attributeUleb(tag);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(
    0,
    encoded.length + 4 + payload.length,
    little,
  );
  return concatenateAttributeBytes(encoded, length, payload);
};
export const attributeVendor = (
  name: string,
  payload: Uint8Array,
  little = true,
): Uint8Array => {
  const nameBytes = new TextEncoder().encode(name);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(
    0,
    4 + nameBytes.length + 1 + payload.length,
    little,
  );
  return concatenateAttributeBytes(
    length,
    nameBytes,
    Uint8Array.of(0),
    payload,
  );
};
export const attributeSection = (
  payload: Uint8Array,
  little = true,
): Uint8Array =>
  concatenateAttributeBytes(
    Uint8Array.of(65),
    attributeVendor("riscv", attributeScope(1n, payload, little), little),
  );
