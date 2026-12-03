import { describe, expect, it } from "vitest";
import { parseExecutableHeader } from "./binaryTarget.js";

const header = (
  bits: 32 | 64,
  little: boolean,
  type: number,
  flags: number,
): Buffer => {
  const bytes = Buffer.alloc(bits === 32 ? 52 : 64);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, bits === 32 ? 1 : 2, little ? 1 : 2, 1]);
  if (little) {
    bytes.writeUInt16LE(type, 16);
    bytes.writeUInt16LE(243, 18);
    bytes.writeUInt32LE(flags, bits === 32 ? 36 : 48);
  } else {
    bytes.writeUInt16BE(type, 16);
    bytes.writeUInt16BE(243, 18);
    bytes.writeUInt32BE(flags, bits === 32 ? 36 : 48);
  }
  return bytes;
};

describe("RISC-V ELF family recognition", () => {
  it.each([
    { bits: 32, little: true, type: 2, flags: 5 },
    { bits: 64, little: true, type: 3, flags: 4 },
    { bits: 32, little: false, type: 1, flags: 0x80000008 },
    { bits: 64, little: false, type: 0xff00, flags: 0x90000010 },
  ] as const)(
    "retains ELF$bits source facts regardless of support (little=$little)",
    ({ bits, little, type, flags }) => {
      const bytes = header(bits, little, type, flags);
      if (bits === 64) bytes.writeUInt32LE(0xfeedface, 36);
      const parsed = parseExecutableHeader(bytes, "arm64");
      if (!parsed.ok) throw new Error(parsed.error);
      expect(parsed.value).toEqual({
        format: "elf",
        architecture: "riscv",
        availableArchitectures: ["riscv"],
        riscv: {
          elfClass: bits,
          byteOrder: little ? "little" : "big",
          type,
          flags,
        },
      });
    },
  );

  it("refuses an invalid encoding instead of inventing source facts", () => {
    const bytes = header(32, true, 2, 5);
    bytes[5] = 0;
    expect(parseExecutableHeader(bytes, "x64")).toEqual({
      ok: false,
      error: "unsupported ELF endianness",
    });
    bytes[5] = 1;
    bytes[4] = 3;
    expect(parseExecutableHeader(bytes, "x64")).toEqual({
      ok: false,
      error: "unsupported ELF class",
    });
  });

  it.each([32, 64] as const)(
    "requires the complete ELF%s header before reading metadata",
    (bits) => {
      const bytes = header(bits, true, 2, 4).subarray(0, bits === 32 ? 39 : 51);
      expect(parseExecutableHeader(bytes, "x64")).toEqual({
        ok: false,
        error: `truncated ELF header: an ELF${bits} header needs ${bits === 32 ? 52 : 64} bytes; the file has ${bytes.length}`,
      });
    },
  );
});
