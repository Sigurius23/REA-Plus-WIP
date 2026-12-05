import { expect, it } from "vitest";
import { parseRiscvIsaDeclaration } from "./riscvIsaDeclaration.js";

it("keeps explicit version spelling and separates ABI-relevant register declarations", () => {
  expect(
    parseRiscvIsaDeclaration("rv32i2p1_m2p0_a2p1_f2p2_d2p2_zca1p0_zve32x1p0"),
  ).toEqual({
    ok: true,
    value: {
      xlen: 32,
      base: "i",
      baseVersion: { major: "2", minor: "1" },
      extensionCount: 6,
      floatingRegisters: true,
      doublePrecision: true,
      compressed: true,
      floatingInIntegerRegisters: false,
      totalStoreOrder: false,
    },
  });
  expect(
    parseRiscvIsaDeclaration("rv64i0002p01_zfinx1p0_ztso1p0"),
  ).toMatchObject({
    ok: true,
    value: {
      xlen: 64,
      baseVersion: { major: "0002", minor: "01" },
      floatingInIntegerRegisters: true,
      totalStoreOrder: true,
    },
  });
});

it.each([
  "RV32I2P1",
  "rv32i",
  "rv32g2p1",
  "rv32i2p1_m2",
  "rv32i2p1_",
  "rv128i2p1",
  "rv32i2p1__m2p0",
  "rv32i2p1_m2p0 junk",
])("does not repair or expand an unqualified declaration: %s", (source) => {
  expect(parseRiscvIsaDeclaration(source).ok).toBe(false);
});
