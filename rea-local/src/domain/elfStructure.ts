import { err, ok, type Result } from "./result.js";

/** A source framing refusal; no provider or ABI interpretation is implied. */
export class ElfStructureError extends Error {
  constructor(
    readonly kind: "malformed" | "unsupported",
    message: string,
  ) {
    super(message);
    this.name = "ElfStructureError";
  }
}

interface ElfProgramRecord {
  readonly type: number;
  readonly offset: bigint;
  readonly size: bigint;
  readonly alignment: bigint;
  readonly virtualAddress: bigint;
  readonly memorySize: bigint;
  readonly flags: number;
}
interface ElfSectionRecord {
  readonly type: number;
  readonly offset: bigint;
  readonly size: bigint;
  readonly alignment: bigint;
  readonly address: bigint;
  readonly entrySize: bigint;
  readonly nameOffset: number;
  readonly flags: bigint;
  readonly link: number;
  readonly info: number;
}

export interface ElfStructure {
  readonly bits: 32 | 64;
  readonly little: boolean;
  readonly machine: number;
  readonly type: number;
  readonly osAbi: number;
  readonly abiVersion: number;
  readonly programCount: number;
  readonly sectionCount: number;
  readonly sectionNameIndex: number;
  readonly program: (index: number) => ElfProgramRecord;
  readonly section: (index: number) => ElfSectionRecord;
  readonly range: (
    offset: bigint,
    size: bigint,
    label: string,
  ) => { offset: number; bytes: number };
}

/**
 * One ELF32/ELF64 fixed-header and table-declaration owner. Both byte orders and
 * section-zero extended numbering are read before absence can be established.
 * Records are accessed on demand; a declared count never allocates an array.
 */
export const readElfStructure = (
  bytes: Buffer,
): Result<ElfStructure, ElfStructureError> => {
  try {
    const fail = (message: string): never => {
      throw new ElfStructureError("malformed", message);
    };
    const unsupported = (message: string): never => {
      throw new ElfStructureError("unsupported", message);
    };
    if (bytes.length < 16 || bytes.toString("hex", 0, 4) !== "7f454c46")
      return err(
        new ElfStructureError(
          "malformed",
          "Expected a complete ELF identification header.",
        ),
      );
    const bits =
      bytes[4] === 1
        ? 32
        : bytes[4] === 2
          ? 64
          : unsupported("Unsupported ELF class.");
    const little =
      bytes[5] === 1
        ? true
        : bytes[5] === 2
          ? false
          : unsupported("Unsupported ELF byte order.");
    const fixedSize = bits === 32 ? 52 : 64;
    if (bytes.length < fixedSize) fail("Truncated ELF fixed header.");
    const u16 = (at: number) =>
      little ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at);
    const u32 = (at: number) =>
      little ? bytes.readUInt32LE(at) : bytes.readUInt32BE(at);
    const u64 = (at: number) =>
      little ? bytes.readBigUInt64LE(at) : bytes.readBigUInt64BE(at);
    if (bytes[6] !== 1 || u32(20) !== 1)
      unsupported("Unsupported ELF header version.");
    if (u16(bits === 32 ? 40 : 52) !== fixedSize)
      unsupported("Unsupported ELF fixed-header size.");
    const range = (offset: bigint, size: bigint, label: string) => {
      if (offset < 0n || size < 0n || offset > BigInt(bytes.length) - size)
        fail(`${label} extends beyond the captured file.`);
      return { offset: Number(offset), bytes: Number(size) };
    };
    const phoff = bits === 32 ? BigInt(u32(28)) : u64(32);
    const shoff = bits === 32 ? BigInt(u32(32)) : u64(40);
    const phwidth = u16(bits === 32 ? 42 : 54);
    const shwidth = u16(bits === 32 ? 46 : 58);
    const rawPhcount = u16(bits === 32 ? 44 : 56);
    const rawShcount = u16(bits === 32 ? 48 : 60);
    const rawNamesIndex = u16(bits === 32 ? 50 : 62);
    const expectedPh = bits === 32 ? 32 : 56;
    const expectedSh = bits === 32 ? 40 : 64;
    const sectionAt = (at: number): ElfSectionRecord =>
      bits === 32
        ? {
            nameOffset: u32(at),
            type: u32(at + 4),
            flags: BigInt(u32(at + 8)),
            address: BigInt(u32(at + 12)),
            offset: BigInt(u32(at + 16)),
            size: BigInt(u32(at + 20)),
            link: u32(at + 24),
            info: u32(at + 28),
            alignment: BigInt(u32(at + 32)),
            entrySize: BigInt(u32(at + 36)),
          }
        : {
            nameOffset: u32(at),
            type: u32(at + 4),
            flags: u64(at + 8),
            address: u64(at + 16),
            offset: u64(at + 24),
            size: u64(at + 32),
            link: u32(at + 40),
            info: u32(at + 44),
            alignment: u64(at + 48),
            entrySize: u64(at + 56),
          };
    let phcount = rawPhcount;
    let shcount = rawShcount;
    let namesIndex = rawNamesIndex;
    const extended =
      rawPhcount === 0xffff ||
      rawNamesIndex === 0xffff ||
      (rawShcount === 0 && shoff !== 0n);
    if (rawShcount >= 0xff00)
      unsupported(
        "Reserved ELF section-count encoding requires a supported section-zero declaration.",
      );
    if (rawNamesIndex >= 0xff00 && rawNamesIndex !== 0xffff)
      unsupported("Reserved ELF section-name index encoding.");
    if (extended) {
      if (shoff === 0n || shwidth !== expectedSh)
        fail("Extended ELF numbering requires a complete section-zero record.");
      const zero = sectionAt(
        range(shoff, BigInt(expectedSh), "ELF section zero").offset,
      );
      if (zero.type !== 0)
        fail("Extended ELF numbering requires SHT_NULL section zero.");
      if (rawShcount === 0) {
        if (zero.size === 0n || zero.size > 0xffffffffn)
          fail("Invalid extended ELF section count.");
        shcount = Number(zero.size);
      }
      if (rawPhcount === 0xffff) phcount = zero.info;
      if (rawNamesIndex === 0xffff) namesIndex = zero.link;
    }
    const admitTable = (
      offset: bigint,
      width: number,
      count: number,
      expected: number,
      label: string,
    ) => {
      if (count === 0) return;
      if (offset === 0n) fail(`${label} has entries but no source offset.`);
      if (width !== expected)
        unsupported(`${label} uses an unsupported record width.`);
      range(offset, BigInt(width) * BigInt(count), label);
    };
    admitTable(phoff, phwidth, phcount, expectedPh, "ELF program header table");
    admitTable(shoff, shwidth, shcount, expectedSh, "ELF section header table");
    if (
      (shcount === 0 && namesIndex !== 0) ||
      (namesIndex !== 0 && namesIndex >= shcount)
    )
      fail("ELF section-name index is outside the complete section table.");
    if (shcount === 0 && shoff !== 0n)
      fail(
        "ELF section-table offset has no complete section-count declaration.",
      );
    const section = (index: number): ElfSectionRecord => {
      if (!Number.isInteger(index) || index < 0 || index >= shcount)
        return fail("ELF section index is outside the declared table.");
      return sectionAt(Number(shoff) + index * shwidth);
    };
    const program = (index: number): ElfProgramRecord => {
      if (!Number.isInteger(index) || index < 0 || index >= phcount)
        return fail("ELF program index is outside the declared table.");
      const at = Number(phoff) + index * phwidth;
      return bits === 32
        ? {
            type: u32(at),
            offset: BigInt(u32(at + 4)),
            virtualAddress: BigInt(u32(at + 8)),
            size: BigInt(u32(at + 16)),
            memorySize: BigInt(u32(at + 20)),
            flags: u32(at + 24),
            alignment: BigInt(u32(at + 28)),
          }
        : {
            type: u32(at),
            flags: u32(at + 4),
            offset: u64(at + 8),
            virtualAddress: u64(at + 16),
            size: u64(at + 32),
            memorySize: u64(at + 40),
            alignment: u64(at + 48),
          };
    };
    return ok({
      bits,
      little,
      machine: u16(18),
      type: u16(16),
      osAbi: bytes.readUInt8(7),
      abiVersion: bytes.readUInt8(8),
      programCount: phcount,
      sectionCount: shcount,
      sectionNameIndex: namesIndex,
      program,
      section,
      range,
    });
  } catch (cause) {
    if (cause instanceof ElfStructureError) return err(cause);
    throw cause;
  }
};
