import { describe, expect, it } from "vitest";
import { parseExecutableHeader } from "./binaryTarget.js";

const header = (
  bits: 32 | 64,
  little: boolean,
  type: number,
  flags: number,
  machine = 20,
): Buffer => {
  const bytes = Buffer.alloc(bits === 32 ? 52 : 64);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, bits === 32 ? 1 : 2, little ? 1 : 2, 1]);
  if (little) {
    bytes.writeUInt16LE(type, 16);
    bytes.writeUInt16LE(machine, 18);
    bytes.writeUInt32LE(flags, bits === 32 ? 36 : 48);
  } else {
    bytes.writeUInt16BE(type, 16);
    bytes.writeUInt16BE(machine, 18);
    bytes.writeUInt32BE(flags, bits === 32 ? 36 : 48);
  }
  return bytes;
};

describe("PowerPC EM_PPC ELF family recognition", () => {
  it.each([
    { bits: 32, little: false, type: 2, flags: 0 },
    { bits: 32, little: true, type: 3, flags: 0x80008000 },
    { bits: 64, little: false, type: 1, flags: 0x10000 },
    { bits: 64, little: true, type: 0xff00, flags: 0x80000001 },
  ] as const)(
    "retains ELF$bits source facts regardless of support (little=$little)",
    ({ bits, little, type, flags }) => {
      const bytes = header(bits, little, type, flags);
      if (bits === 64) bytes.writeUInt32BE(0xfeedface, 36);
      const parsed = parseExecutableHeader(bytes, "arm64");
      if (!parsed.ok) throw new Error(parsed.error);
      expect(parsed.value).toEqual({
        format: "elf",
        architecture: "powerpc",
        availableArchitectures: ["powerpc"],
        powerpc: {
          elfClass: bits,
          byteOrder: little ? "little" : "big",
          type,
          flags,
        },
      });
    },
  );

  it("keeps EM_PPC64 outside the 32-bit family", () => {
    expect(parseExecutableHeader(header(64, false, 2, 0, 21), "x64")).toEqual({
      ok: false,
      error: "unsupported ELF architecture",
    });
  });

  it("does not broaden PowerPC recognition to Mach-O", () => {
    const bytes = Buffer.alloc(28);
    bytes.writeUInt32BE(0xfeedface, 0);
    bytes.writeUInt32BE(18, 4);
    expect(parseExecutableHeader(bytes, "arm64")).toEqual({
      ok: false,
      error: "unsupported Mach-O architecture",
    });
  });

  it.each([32, 64] as const)(
    "requires the complete ELF%s header before reading flags",
    (bits) => {
      const bytes = header(bits, false, 2, 0).subarray(
        0,
        bits === 32 ? 39 : 51,
      );
      expect(parseExecutableHeader(bytes, "x64")).toEqual({
        ok: false,
        error: `truncated ELF header: an ELF${bits} header needs ${bits === 32 ? 52 : 64} bytes; the file has ${bytes.length}`,
      });
    },
  );

  it("refuses invalid class and endian instead of inventing source facts", () => {
    const bytes = header(32, false, 2, 0);
    bytes[5] = 0;
    expect(parseExecutableHeader(bytes, "x64")).toEqual({
      ok: false,
      error: "unsupported ELF endianness",
    });
    bytes[5] = 2;
    bytes[4] = 3;
    expect(parseExecutableHeader(bytes, "x64")).toEqual({
      ok: false,
      error: "unsupported ELF class",
    });
  });
});
