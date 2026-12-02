import { devicetreeFixture, type FixtureNode } from "./fdt.fixture.js";
/** Reuse the shared writer while making exact, independently-sized reservation maps. */
export const devicetreeReservationsFixture = (
  reservations: readonly (readonly [bigint, bigint])[],
  root: FixtureNode = { name: "" },
): Buffer => {
  const original = devicetreeFixture(root);
  const start = original.readUInt32BE(16);
  const oldStructure = original.readUInt32BE(8);
  const map = Buffer.alloc((reservations.length + 1) * 16);
  reservations.forEach(([address, size], i) => {
    map.writeBigUInt64BE(address, i * 16);
    map.writeBigUInt64BE(size, i * 16 + 8);
  });
  const shift = map.length - (oldStructure - start);
  const header = Buffer.from(original.subarray(0, start));
  header.writeUInt32BE(original.length + shift, 4);
  header.writeUInt32BE(oldStructure + shift, 8);
  header.writeUInt32BE(original.readUInt32BE(12) + shift, 12);
  return Buffer.concat([header, map, original.subarray(oldStructure)]);
};
