import { err, ok, type Result } from "./result.js";

/** Header extent used by this reader, including the reserved tail. */
export const DOL_HEADER_SIZE = 0x100;
export const DOL_TEXT_SECTION_COUNT = 7;
export const DOL_DATA_SECTION_COUNT = 11;
/** Initial cached MEM1 load policy; not the general DOL address grammar. */
export const DOL_MEMORY_START = 0x8000_0000;
export const DOL_RAM_END = 0x8180_0000;
/** Whole-file BinaryLoader extent admitted by the initial 32-bit import. */
export const DOL_MAX_FILE_BYTES = 0xffff_ffff;
const UINT32_END = 0x1_0000_0000;

export type DolSection = {
  readonly kind: "text" | "data";
  readonly index: number;
  readonly fileOffset: number;
  readonly address: number;
  readonly size: number;
};
export type DolRange = {
  readonly address: number;
  readonly size: number;
};

/** Structural declarations; use admission before treating them as a load plan. */
export type DolHeader = {
  /** Exact first 256 bytes, retaining unused slots and reserved declarations. */
  readonly rawHeaderHex: string;
  /** Used text slots, then used data slots, in original slot order. */
  readonly sections: DolSection[];
  readonly bss: DolRange;
  /** BSS minus the union of intersecting declared data ranges. */
  readonly bssGaps: DolRange[];
  readonly bssOverlaps: number[];
  readonly entryPoint: number;
};

const hex = (value: number): string => `0x${value.toString(16)}`;

const readSlots = (
  view: DataView,
  kind: DolSection["kind"],
  count: number,
  tables: {
    readonly offset: number;
    readonly address: number;
    readonly size: number;
  },
): DolSection[] =>
  Array.from({ length: count }, (_, index) => ({
    kind,
    index,
    fileOffset: view.getUint32(tables.offset + index * 4, false),
    address: view.getUint32(tables.address + index * 4, false),
    size: view.getUint32(tables.size + index * 4, false),
  })).filter((slot) => slot.size > 0);

export const dolRangesOverlap = (left: DolRange, right: DolRange): boolean =>
  left.size > 0 &&
  right.size > 0 &&
  left.address < right.address + right.size &&
  right.address < left.address + left.size;

const deriveBss = (
  sections: readonly DolSection[],
  bss: DolRange,
): Pick<DolHeader, "bssGaps" | "bssOverlaps"> => {
  const data = sections.filter(
    (section) => section.kind === "data" && dolRangesOverlap(section, bss),
  );
  const bssOverlaps = data.map((section) => section.index);
  const bssGaps: DolRange[] = [];
  const end = bss.address + bss.size;
  let cursor = bss.address;
  for (const section of data.toSorted(
    (left, right) => left.address - right.address,
  )) {
    const start = Math.max(bss.address, section.address);
    const coveredEnd = Math.min(end, section.address + section.size);
    if (cursor < start) bssGaps.push({ address: cursor, size: start - cursor });
    cursor = Math.max(cursor, coveredEnd);
  }
  if (cursor < end) bssGaps.push({ address: cursor, size: end - cursor });
  return { bssGaps, bssOverlaps };
};

/** Read declared ranges without rounding, allocating section bytes or executing code. */
export const parseDolHeader = (
  bytes: Uint8Array,
  fileSize: number = bytes.length,
): Result<DolHeader, string> => {
  if (!Number.isSafeInteger(fileSize) || fileSize < 0)
    return err("DOL file size must be a nonnegative safe integer");
  if (fileSize < DOL_HEADER_SIZE)
    return err(
      `DOL header is truncated: needs ${DOL_HEADER_SIZE} bytes; the file has ${fileSize}`,
    );
  if (bytes.length < DOL_HEADER_SIZE)
    return err(
      `DOL header bytes are incomplete: needs ${DOL_HEADER_SIZE} bytes; ${bytes.length} were supplied`,
    );
  const view = new DataView(bytes.buffer, bytes.byteOffset, DOL_HEADER_SIZE);
  const sections = [
    ...readSlots(view, "text", DOL_TEXT_SECTION_COUNT, {
      offset: 0x00,
      address: 0x48,
      size: 0x90,
    }),
    ...readSlots(view, "data", DOL_DATA_SECTION_COUNT, {
      offset: 0x1c,
      address: 0x64,
      size: 0xac,
    }),
  ];
  for (const section of sections) {
    const name = `${section.kind} ${section.index}`;
    const fileEnd = section.fileOffset + section.size;
    if (section.fileOffset < DOL_HEADER_SIZE)
      return err(
        `${name}: file offset ${hex(section.fileOffset)} overlaps the ${DOL_HEADER_SIZE}-byte header extent`,
      );
    if (fileEnd > fileSize)
      return err(
        `${name}: file range ${hex(section.fileOffset)}..${hex(fileEnd)} exceeds the ${fileSize}-byte file`,
      );
    if (section.address + section.size > UINT32_END)
      return err(`${name}: declared load range wraps the 32-bit address space`);
  }
  const bss = {
    address: view.getUint32(0xd8, false),
    size: view.getUint32(0xdc, false),
  };
  if (bss.address + bss.size > UINT32_END)
    return err("bss: declared range wraps the 32-bit address space");
  return ok({
    rawHeaderHex: Array.from(bytes.subarray(0, DOL_HEADER_SIZE), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
    sections,
    bss,
    ...deriveBss(sections, bss),
    entryPoint: view.getUint32(0xe0, false),
  });
};

/** Constraints of the disjoint, aligned, cached-MEM1 static import lane. */
export const dolLoadPolicyRejection = (
  header: DolHeader,
  fileBytes: number,
): string | undefined => {
  if (fileBytes > DOL_MAX_FILE_BYTES)
    return "The initial 32-bit DOL BinaryLoader import requires a whole-file extent at most 0xffffffff bytes";
  const text = header.sections.filter((section) => section.kind === "text");
  if (text.length === 0)
    return "The initial DOL load profile requires at least one used text section";
  for (const section of header.sections) {
    const name = `${section.kind} ${section.index}`;
    if (
      section.address < DOL_MEMORY_START ||
      section.address + section.size > DOL_RAM_END
    )
      return `The initial DOL load profile requires ${name} inside cached MEM1 ${hex(DOL_MEMORY_START)}..${hex(DOL_RAM_END)}`;
    if (section.kind !== "text") continue;
    for (const [field, value] of [
      ["file offset", section.fileOffset],
      ["load address", section.address],
      ["size", section.size],
    ] as const)
      if (value % 4 !== 0)
        return `The initial PowerPC DOL load profile requires ${name} ${field} ${hex(value)} to be 4-byte aligned`;
  }
  for (const [index, left] of header.sections.entries()) {
    for (const right of header.sections.slice(index + 1)) {
      const names = `${left.kind} ${left.index} and ${right.kind} ${right.index}`;
      if (dolRangesOverlap(left, right))
        return `The initial DOL load profile rejects ${names} overlapping in load address range`;
      if (
        dolRangesOverlap(
          { address: left.fileOffset, size: left.size },
          { address: right.fileOffset, size: right.size },
        )
      )
        return `The initial DOL load profile rejects ${names} overlapping in file range`;
    }
  }
  if (header.entryPoint % 4 !== 0)
    return `The PowerPC DOL entry ${hex(header.entryPoint)} must be 4-byte aligned`;
  if (
    !text.some(
      (section) =>
        header.entryPoint >= section.address &&
        header.entryPoint < section.address + section.size,
    )
  )
    return `The initial DOL entry ${hex(header.entryPoint)} must lie inside a used text section`;
  if (header.bss.size > 0) {
    if (
      header.bss.address < DOL_MEMORY_START ||
      header.bss.address + header.bss.size > DOL_RAM_END
    )
      return "The initial DOL load profile requires nonempty BSS inside cached MEM1";
    if (text.some((section) => dolRangesOverlap(section, header.bss)))
      return "The initial DOL load profile rejects BSS overlapping a text section";
  }
  return undefined;
};
