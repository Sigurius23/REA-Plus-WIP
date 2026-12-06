import { createHash } from "node:crypto";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readRiscvElfAttributes } from "../../../src/application/RiscvElfAttributes.js";
import type { ElfFamilyMetadata } from "../../../src/domain/binaryTargetTypes.js";
import {
  attributeInteger,
  attributeString,
  concatenateAttributeBytes,
} from "../../../src/domain/elfAttributes.fixture.js";
import { attributeSection } from "../../../src/domain/riscvAttributes.fixture.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const buildElf = (
  options: {
    bits?: 32 | 64;
    little?: boolean;
    program?: boolean;
    section?: boolean;
    extended?: boolean;
    payload?: Uint8Array;
    sectionTableOffset?: number;
  } = {},
) => {
  const bits = options.bits ?? 32;
  const little = options.little ?? true;
  const program = options.program ?? true;
  const section = options.section ?? true;
  const payload =
    options.payload ??
    attributeSection(
      concatenateAttributeBytes(
        attributeInteger(4n, 16n),
        attributeString(5n, "rv32i2p1_m2p0"),
      ),
      little,
    );
  const sectionSize = bits === 32 ? 40 : 64;
  const programSize = bits === 32 ? 32 : 56;
  const sectionOffset = options.sectionTableOffset ?? 256;
  const dataOffset = 512;
  const bytes = Buffer.alloc(
    Math.max(
      dataOffset + payload.length,
      section ? sectionOffset + sectionSize * 2 : 0,
    ),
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
  const uint = (offset: number, value: number) =>
    bits === 32
      ? u32(offset, value)
      : little
        ? bytes.writeBigUInt64LE(BigInt(value), offset)
        : bytes.writeBigUInt64BE(BigInt(value), offset);
  u16(16, 2);
  u16(18, 243);
  u32(20, 1);
  u32(bits === 32 ? 36 : 48, 4);
  uint(bits === 32 ? 28 : 32, program ? 128 : 0);
  uint(bits === 32 ? 32 : 40, section ? sectionOffset : 0);
  u16(bits === 32 ? 40 : 52, bits === 32 ? 52 : 64);
  u16(bits === 32 ? 42 : 54, programSize);
  u16(bits === 32 ? 44 : 56, program ? (options.extended ? 0xffff : 1) : 0);
  u16(bits === 32 ? 46 : 58, sectionSize);
  u16(bits === 32 ? 48 : 60, section ? (options.extended ? 0 : 2) : 0);
  if (program) {
    u32(128, 0x70000003);
    uint(128 + (bits === 32 ? 4 : 8), dataOffset);
    uint(128 + (bits === 32 ? 16 : 32), payload.length);
  }
  if (section) {
    u32(sectionOffset + sectionSize + 4, 0x70000003);
    uint(sectionOffset + sectionSize + (bits === 32 ? 16 : 24), dataOffset);
    uint(sectionOffset + sectionSize + (bits === 32 ? 20 : 32), payload.length);
    if (options.extended) {
      uint(sectionOffset + (bits === 32 ? 20 : 32), 2);
      u32(sectionOffset + (bits === 32 ? 28 : 44), program ? 1 : 0);
    }
  }
  bytes.set(payload, dataOffset);
  const metadata: ElfFamilyMetadata = {
    elfClass: bits,
    byteOrder: little ? "little" : "big",
    type: 2,
    flags: 4,
  };
  return { bytes, payload, dataOffset, metadata, sectionOffset, sectionSize };
};

const inspect = async (
  fixture: ReturnType<typeof buildElf>,
  budget = 1_000_000,
  check = () => {},
) => {
  const root = await createTestTempDirectory("rea-riscv-attributes-");
  const path = join(root, "control.elf");
  await writeFile(path, fixture.bytes);
  const handle = await open(path, "r");
  try {
    const result = await readRiscvElfAttributes(
      handle,
      fixture.metadata,
      check,
      { representationBudgetBytes: budget },
    );
    if (!result.ok) throw Error(result.error);
    expect((await handle.stat()).size).toBe(fixture.bytes.length);
    return result.value;
  } finally {
    await handle.close();
  }
};

describe("RISC-V ELF attribute file boundary", () => {
  it.each([
    { bits: 32, little: true },
    { bits: 32, little: false },
    { bits: 64, little: true },
    { bits: 64, little: false },
  ] as const)(
    "retains program/section aliases and full typed-table coverage: %j",
    async (options) => {
      const f = buildElf(options);
      const value = await inspect(f);
      expect(value.status).toBe("complete");
      expect(value.limitations).toEqual([]);
      expect(value.tables).toMatchObject([
        { kind: "section", declared: 2, examined: 2 },
        { kind: "program", declared: 1, examined: 1 },
      ]);
      expect(value.sources.map((source) => source.origin)).toEqual([
        { kind: "section", index: 1 },
        { kind: "program", index: 0 },
      ]);
      for (const source of value.sources)
        expect(source).toMatchObject({
          fileOffset: 512,
          size: f.payload.length,
          sourceBytes: f.payload.length,
          sha256: digest(f.payload),
          capture: {
            kind: "complete",
            rawHex: Buffer.from(f.payload).toString("hex"),
          },
          parseStatus: "complete",
          formatVersion: 65,
        });
    },
  );

  it("examines program-only declarations without inventing absent sections", async () => {
    const f = buildElf({ section: false });
    const value = await inspect(f);
    expect(value.status).toBe("complete");
    expect(value.tables[0]).toMatchObject({
      kind: "section",
      declared: 0,
      examined: 0,
    });
    expect(value.sources).toHaveLength(1);
    expect(value.sources[0]!.origin.kind).toBe("program");
  });

  it.each([32, 64] as const)(
    "reads extended ELF%s counts through section zero",
    async (bits) => {
      const value = await inspect(buildElf({ bits, extended: true }));
      expect(value.status).toBe("complete");
      expect(value.tables).toMatchObject([
        { declared: 2, examined: 2, extendedNumbering: true },
        { declared: 1, examined: 1, extendedNumbering: true },
      ]);
      expect(value.sources).toHaveLength(2);
    },
  );

  it("reports incomplete section-table coverage while preserving a complete program declaration", async () => {
    const f = buildElf({ sectionTableOffset: 2048 });
    f.bytes = f.bytes.subarray(0, f.sectionOffset + f.sectionSize + 5);
    const value = await inspect(f);
    expect(value.status).toBe("partial");
    expect(value.tables[0]).toMatchObject({ declared: 2, examined: 1 });
    expect(value.sources).toHaveLength(1);
    expect(value.sources[0]!.origin.kind).toBe("program");
    expect(value.limitations.join(" ")).toContain("1 of 2 complete headers");
  });

  it("streams uncaptured large payload identity instead of allocating declared section size", async () => {
    const payload = new Uint8Array(2 * 1024 * 1024);
    payload.fill(0xa5);
    payload[0] = 65;
    const f = buildElf({ payload, program: false });
    const value = await inspect(f, 8192);
    expect(value.status).toBe("partial");
    expect(value.sources[0]).toMatchObject({
      sourceBytes: payload.length,
      sha256: digest(payload),
      capture: {
        kind: "source-range",
        reason: expect.stringContaining("representation capacity"),
      },
      parseStatus: "partial",
      vendors: [],
    });
  });

  it("preserves source ranges and partial-byte digests for declared payload truncation", async () => {
    const f = buildElf({ program: false });
    f.bytes.writeUInt32LE(
      f.payload.length + 9,
      f.sectionOffset + f.sectionSize + 20,
    );
    const value = await inspect(f);
    expect(value.status).toBe("partial");
    expect(value.sources[0]).toMatchObject({
      size: f.payload.length + 9,
      sourceBytes: f.payload.length,
      sha256: digest(f.payload),
      capture: { kind: "source-range" },
      issues: [{ kind: "malformed" }],
    });
  });

  it("preserves cancellation identity and leaves descriptor cleanup to its caller", async () => {
    const payload = new Uint8Array(1024 * 1024);
    payload[0] = 65;
    const f = buildElf({ payload, program: false });
    const failure = new Error("owned cancellation");
    let calls = 0;
    await expect(
      inspect(f, 8192, () => {
        if (++calls === 30) throw failure;
      }),
    ).rejects.toBe(failure);
    expect(calls).toBe(30);
  });
});

it.each([true, false])(
  "keeps encoded section bytes distinct from an uncompressed program alias, little=%s",
  async (little) => {
    const fixture = buildElf({ little });
    const flagsOffset = fixture.sectionOffset + fixture.sectionSize + 8;
    if (little) fixture.bytes.writeUInt32LE(0x800, flagsOffset);
    else fixture.bytes.writeUInt32BE(0x800, flagsOffset);
    const value = await inspect(fixture);
    expect(value.status).toBe("partial");
    expect(value.sources[0]).toMatchObject({
      origin: { kind: "section", index: 1 },
      sectionFlags: "2048",
      parseStatus: "partial",
      formatVersion: null,
      vendors: [],
      sha256: digest(fixture.payload),
      capture: {
        kind: "complete",
        rawHex: Buffer.from(fixture.payload).toString("hex"),
      },
      issues: [
        {
          kind: "unqualified",
          reason: expect.stringContaining("SHF_COMPRESSED"),
        },
      ],
    });
    expect(value.sources[1]).toMatchObject({
      origin: { kind: "program", index: 0 },
      parseStatus: "complete",
      formatVersion: 65,
    });
    expect(value.sources[1]).not.toHaveProperty("sectionFlags");
    const control = await inspect(buildElf({ little }));
    expect(control.status).toBe("complete");
    expect(control.sources.every((source) => !("sectionFlags" in source))).toBe(
      true,
    );
  },
);
