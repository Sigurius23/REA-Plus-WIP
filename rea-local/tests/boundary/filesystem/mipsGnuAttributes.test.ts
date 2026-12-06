import { createHash } from "node:crypto";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readMipsGnuElfAttributes } from "../../../src/application/MipsGnuElfAttributes.js";
import { parseBinaryTarget } from "../../../src/application/BinaryTargetResolver.js";
import type { ElfFamilyMetadata } from "../../../src/domain/binaryTargetTypes.js";
import { attributeInteger } from "../../../src/domain/elfAttributes.fixture.js";
import { gnuAttributeSection } from "../../../src/domain/mipsGnuAttributes.fixture.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const buildElf = (
  options: {
    bits?: 32 | 64;
    little?: boolean;
    payload?: Uint8Array;
    flags?: bigint;
    sectionOffset?: number;
    sectionType?: number;
    extended?: boolean;
  } = {},
) => {
  const bits = options.bits ?? 32,
    little = options.little ?? true,
    sectionOffset = options.sectionOffset ?? 256;
  const payload =
    options.payload ?? gnuAttributeSection(attributeInteger(4n, 1n), little);
  const sectionSize = bits === 32 ? 40 : 64,
    programSize = bits === 32 ? 32 : 56,
    dataOffset = 512;
  const bytes = Buffer.alloc(
    Math.max(dataOffset + payload.length, sectionOffset + 2 * sectionSize),
  );
  bytes.set([0x7f, 0x45, 0x4c, 0x46, bits === 32 ? 1 : 2, little ? 1 : 2, 1]);
  const u16 = (offset: number, value: number) =>
    little
      ? bytes.writeUInt16LE(value, offset)
      : bytes.writeUInt16BE(value, offset);
  const u32 = (offset: number, value: number) =>
    little
      ? bytes.writeUInt32LE(value, offset)
      : bytes.writeUInt32BE(value, offset);
  const uint = (offset: number, value: bigint) =>
    bits === 32
      ? u32(offset, Number(value))
      : little
        ? bytes.writeBigUInt64LE(value, offset)
        : bytes.writeBigUInt64BE(value, offset);
  u16(16, 2);
  u16(18, 8);
  u32(20, 1);
  u32(bits === 32 ? 36 : 48, 0x70001001);
  uint(bits === 32 ? 28 : 32, 128n);
  uint(bits === 32 ? 32 : 40, BigInt(sectionOffset));
  u16(bits === 32 ? 40 : 52, bits === 32 ? 52 : 64);
  u16(bits === 32 ? 42 : 54, programSize);
  u16(bits === 32 ? 44 : 56, options.extended ? 0xffff : 1);
  u16(bits === 32 ? 46 : 58, sectionSize);
  u16(bits === 32 ? 48 : 60, options.extended ? 0 : 2);
  u32(128, 1); // A load header, never a GNU attribute origin.
  u32(sectionOffset + sectionSize + 4, options.sectionType ?? 0x6ffffff5);
  uint(sectionOffset + sectionSize + 8, options.flags ?? 0n);
  uint(
    sectionOffset + sectionSize + (bits === 32 ? 16 : 24),
    BigInt(dataOffset),
  );
  uint(
    sectionOffset + sectionSize + (bits === 32 ? 20 : 32),
    BigInt(payload.length),
  );
  if (options.extended) {
    uint(sectionOffset + (bits === 32 ? 20 : 32), 2n);
    u32(sectionOffset + (bits === 32 ? 28 : 44), 1);
  }
  bytes.set(payload, dataOffset);
  const metadata: ElfFamilyMetadata = {
    elfClass: bits,
    byteOrder: little ? "little" : "big",
    type: 2,
    flags: 0x70001001,
  };
  return { bytes, payload, metadata, dataOffset, sectionOffset, sectionSize };
};
const materialize = async (fixture: ReturnType<typeof buildElf>) => {
  const directory = await createTestTempDirectory("rea-mips-gnu-attributes-");
  const path = join(directory, "control.elf");
  await writeFile(path, fixture.bytes);
  return path;
};
const inspect = async (
  fixture: ReturnType<typeof buildElf>,
  budget = 1_000_000,
) => {
  const handle = await open(await materialize(fixture), "r");
  try {
    const result = await readMipsGnuElfAttributes(
      handle,
      fixture.metadata,
      () => {},
      { representationBudgetBytes: budget },
    );
    if (!result.ok) throw Error(result.error);
    expect((await handle.stat()).size).toBe(fixture.bytes.length);
    return result.value;
  } finally {
    await handle.close();
  }
};

describe("MIPS GNU attribute file boundary", () => {
  it.each([
    { bits: 32, little: true },
    { bits: 32, little: false },
    { bits: 64, little: true },
    { bits: 64, little: false },
  ] as const)(
    "retains typed source ranges, raw flags and values %j",
    async (options) => {
      const flags = options.bits === 64 ? 1n << 63n : 0x40000000n;
      const fixture = buildElf({ ...options, flags });
      const value = await inspect(fixture);
      expect(value.status).toBe("complete");
      expect(value.limitations).toEqual([]);
      expect(value.tables).toMatchObject([
        { kind: "section", declared: 2, examined: 2 },
        { kind: "program", declared: 1, examined: 1 },
      ]);
      expect(value.sources).toHaveLength(1);
      const source = value.sources[0]!;
      expect(source).toMatchObject({
        origin: { kind: "section", index: 1 },
        fileOffset: 512,
        size: fixture.payload.length,
        sourceBytes: fixture.payload.length,
        sha256: digest(fixture.payload),
        sectionFlags: flags.toString(),
        capture: {
          kind: "complete",
          rawHex: Buffer.from(fixture.payload).toString("hex"),
        },
        parseStatus: "complete",
        formatVersion: 65,
      });
      expect(source.vendors[0]!.subsections[0]!.attributes).toMatchObject([
        {
          mandatory: null,
          name: "Tag_GNU_MIPS_ABI_FP",
          value: { kind: "integer", unsignedDecimal: "1" },
        },
      ]);
    },
  );
  it("does not treat a familiar payload with the wrong section type as GNU declarations", async () => {
    const value = await inspect(buildElf({ sectionType: 1 }));
    expect(value.status).toBe("complete");
    expect(value.sources).toEqual([]);
  });
  it.each([true, false])(
    "keeps declared compressed sources opaque even when bytes look like uncompressed attributes, little=%s",
    async (little) => {
      const fixture = buildElf({ little, flags: 0x800n });
      const value = await inspect(fixture);
      expect(value.status).toBe("partial");
      expect(value.sources[0]).toMatchObject({
        sectionFlags: "2048",
        capture: {
          kind: "complete",
          rawHex: Buffer.from(fixture.payload).toString("hex"),
        },
        sha256: digest(fixture.payload),
        parseStatus: "partial",
        formatVersion: null,
        vendors: [],
        issues: [
          {
            kind: "unqualified",
            reason: expect.stringContaining("SHF_COMPRESSED"),
          },
        ],
      });
      const control = await inspect(buildElf({ little }));
      expect(control.sources[0]!.parseStatus).toBe("complete");
    },
  );
  it("reads ELF64 extended counts without changing the existing ELF32 ABI-flags policy", async () => {
    const value = await inspect(buildElf({ bits: 64, extended: true }));
    expect(value.tables).toMatchObject([
      { declared: 2, examined: 2, extendedNumbering: true },
      { declared: 1, examined: 1, extendedNumbering: true },
    ]);
    expect(value.sources).toHaveLength(1);
  });
  it("preserves incomplete table coverage alongside resolver-owned GNU and ABI observations", async () => {
    const fixture = buildElf({ sectionOffset: 2048 });
    fixture.bytes = fixture.bytes.subarray(
      0,
      fixture.sectionOffset + fixture.sectionSize + 5,
    );
    const path = await materialize(fixture);
    const parsed = await parseBinaryTarget(path);
    if (!parsed.ok) throw parsed.error;
    if (
      parsed.value.kind !== "executable" ||
      parsed.value.architecture !== "mips"
    )
      throw Error("Expected MIPS");
    expect(parsed.value.sha256).toBe(digest(fixture.bytes));
    expect(parsed.value.mips.abiFlags).toBeNull();
    expect(parsed.value.mips.gnuAttributes).toMatchObject({
      status: "partial",
      tables: [
        { declared: 2, examined: 1 },
        { declared: 1, examined: 1 },
      ],
      sources: [],
    });
    expect(parsed.value.mips.limitations?.join(" ")).toContain(
      "unavailable headers remain unknown",
    );
  });
  it("streams encoded source identity and keeps compression distinct from capture capacity", async () => {
    const payload = new Uint8Array(2 * 1024 * 1024).fill(65);
    const value = await inspect(buildElf({ payload, flags: 0x800n }), 8192);
    expect(value.sources[0]).toMatchObject({
      sectionFlags: "2048",
      formatVersion: null,
      sourceBytes: payload.length,
      sha256: digest(payload),
      capture: { kind: "source-range" },
      parseStatus: "partial",
      vendors: [],
    });
    expect(value.sources[0]!.issues.map((i) => i.kind)).toEqual([
      "capacity",
      "unqualified",
    ]);
  });
  it("preserves caller cancellation identity and keeps descriptor ownership with the caller", async () => {
    const fixture = buildElf({ payload: new Uint8Array(1024 * 1024).fill(65) });
    const handle = await open(await materialize(fixture), "r");
    const cancelled = new Error("owned cancellation");
    let checks = 0;
    try {
      await expect(
        readMipsGnuElfAttributes(
          handle,
          fixture.metadata,
          () => {
            if (++checks === 25) throw cancelled;
          },
          { representationBudgetBytes: 8192 },
        ),
      ).rejects.toBe(cancelled);
      expect((await handle.stat()).size).toBe(fixture.bytes.length);
    } finally {
      await handle.close();
    }
  });
});
