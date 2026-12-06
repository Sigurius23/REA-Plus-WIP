import { createHash } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import type { ElfFamilyMetadata } from "../domain/binaryTargetTypes.js";
import type {
  ElfAttributesInspection,
  ElfAttributeValue,
  ElfAttributeSection,
} from "../domain/elfAttributes.js";
import { err, ok, type Result } from "../domain/result.js";

/** A family owns typed source selection; common ELF traversal owns coverage. */
export interface ElfAttributeSourceDialect<
  V extends ElfAttributeValue,
  M extends boolean | null,
> {
  readonly label: string;
  readonly elfMachine: number;
  readonly sectionType: number;
  readonly programType?: number;
  readonly inspectSectionFlags?: boolean;
  readonly parsePayload: (
    bytes: Uint8Array,
    byteOrder: "little" | "big",
    options: {
      readonly fileOffset: number;
      readonly representationBudgetBytes: number;
    },
  ) => Result<
    {
      readonly section: ElfAttributeSection<V, M>;
      readonly representationBytes: number;
    },
    string
  >;
}
const WINDOW_BYTES = 64 * 1024;
const max = Number.MAX_SAFE_INTEGER;
// Account for JSON fields, UTF-16 storage and serialized UTF-8 before retention.
// This is representation capacity, never an ELF format or section-size maximum.

/**
 * Inspect the dialect's typed attribute sources through the caller's descriptor.
 * Table entries and uncaptured attribute payloads are streamed. Complete raw hex
 * is retained only after accounting for its input buffer, UTF-16 hex and JSON
 * expansion; metadata exhaustion produces explicit partial coverage.
 * The caller owns descriptor cleanup and its final whole-file stability check.
 */
export const readElfAttributes = async <
  V extends ElfAttributeValue,
  M extends boolean | null,
>(
  handle: FileHandle,
  metadata: ElfFamilyMetadata,
  checkCancelled: () => void,
  options: { readonly representationBudgetBytes: number },
  dialect: ElfAttributeSourceDialect<V, M>,
): Promise<Result<ElfAttributesInspection<V, M>, string>> => {
  const sourceRepresentationBytes =
    JSON.stringify({
      origin: { kind: "section", index: max },
      fileOffset: max,
      size: max,
      sourceBytes: max,
      sha256: "f".repeat(64),
      capture: {
        kind: "source-range",
        reason:
          "Source is retained by range and digest because the caller's representation capacity cannot retain all bytes",
      },
      parseStatus: "partial",
      formatVersion: 255,
      vendors: [],
      issues: [],
      ...(dialect.inspectSectionFlags
        ? { sectionFlags: "18446744073709551615" }
        : {}),
    }).length * 3;

  const budget = options.representationBudgetBytes;
  if (!Number.isSafeInteger(budget) || budget < 0)
    return err(
      `${dialect.label} attribute representation capacity must be a nonnegative safe integer`,
    );
  checkCancelled();
  const fileSize = (await handle.stat()).size;
  checkCancelled();
  if (!Number.isSafeInteger(fileSize) || fileSize < 0)
    return err(`${dialect.label} ELF file size is not safely representable`);
  const read = async (
    offset: number,
    length: number,
    label: string,
  ): Promise<Result<Buffer, string>> => {
    checkCancelled();
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(length) ||
      offset < 0 ||
      length < 0 ||
      offset > fileSize - length
    )
      return err(`${dialect.label} ${label} lies outside the file`);
    const bytes = Buffer.alloc(length);
    let total = 0;
    while (total < length) {
      checkCancelled();
      const observed = await handle.read(
        bytes,
        total,
        length - total,
        offset + total,
      );
      checkCancelled();
      if (observed.bytesRead === 0)
        return err(`truncated ${dialect.label} ${label}`);
      total += observed.bytesRead;
    }
    return ok(bytes);
  };
  const bits = metadata.elfClass;
  const headerSize = bits === 32 ? 52 : 64;
  const header = await read(0, headerSize, `ELF${bits} header`);
  if (!header.ok) return header;
  const bytes = header.value;
  const little = metadata.byteOrder === "little";
  const u16 = (data: Buffer, offset: number) =>
    little ? data.readUInt16LE(offset) : data.readUInt16BE(offset);
  const u32 = (data: Buffer, offset: number) =>
    little ? data.readUInt32LE(offset) : data.readUInt32BE(offset);
  const uint = (data: Buffer, offset: number) =>
    bits === 32
      ? BigInt(u32(data, offset))
      : little
        ? data.readBigUInt64LE(offset)
        : data.readBigUInt64BE(offset);
  const numeric = (value: bigint, label: string): Result<number, string> =>
    value > BigInt(max)
      ? err(
          `${dialect.label} ${label} ${value} is outside the safely representable captured-file coordinate range`,
        )
      : ok(Number(value));
  if (
    bytes.toString("hex", 0, 4) !== "7f454c46" ||
    bytes[4] !== (bits === 32 ? 1 : 2) ||
    bytes[5] !== (little ? 1 : 2) ||
    u16(bytes, 18) !== dialect.elfMachine ||
    u16(bytes, 16) !== metadata.type ||
    u32(bytes, bits === 32 ? 36 : 48) !== metadata.flags
  )
    return err(
      `${dialect.label} ELF header no longer matches the resolved identity`,
    );
  if (
    bytes[6] !== 1 ||
    u32(bytes, 20) !== 1 ||
    u16(bytes, bits === 32 ? 40 : 52) !== headerSize
  )
    return err(`invalid ${dialect.label} ELF${bits} version or header size`);
  const sectionOffset = numeric(
    uint(bytes, bits === 32 ? 32 : 40),
    "section-table offset",
  );
  if (!sectionOffset.ok) return sectionOffset;
  const programOffset = numeric(
    uint(bytes, bits === 32 ? 28 : 32),
    "program-table offset",
  );
  if (!programOffset.ok) return programOffset;
  const sectionSize = bits === 32 ? 40 : 64;
  const programSize = bits === 32 ? 32 : 56;
  const sectionStride = u16(bytes, bits === 32 ? 46 : 58);
  const programStride = u16(bytes, bits === 32 ? 42 : 54);
  const rawSectionCount = u16(bytes, bits === 32 ? 48 : 60);
  const rawProgramCount = u16(bytes, bits === 32 ? 44 : 56);
  const sectionExtended = rawSectionCount === 0 && sectionOffset.value !== 0;
  const programExtended = rawProgramCount === 0xffff;
  const limitations: string[] = [];
  let status: "complete" | "partial" = "complete";
  let sectionCount: number | null = rawSectionCount;
  let programCount: number | null = rawProgramCount;
  if (rawSectionCount >= 0xff00) {
    status = "partial";
    limitations.push(
      `${dialect.label} reserved section-count field ${rawSectionCount} is not a qualified extended count`,
    );
    sectionCount = null;
  }
  if (sectionExtended || programExtended) {
    if (
      sectionOffset.value < headerSize ||
      sectionStride !== sectionSize ||
      sectionOffset.value > fileSize - sectionSize
    ) {
      status = "partial";
      limitations.push(
        `${dialect.label} extended table numbering requires an available complete section-zero header; declarations in unavailable tables remain unknown`,
      );
      if (sectionExtended) sectionCount = null;
      if (programExtended) programCount = null;
    } else {
      const zero = await read(
        sectionOffset.value,
        sectionSize,
        "section-zero header",
      );
      if (!zero.ok) return zero;
      if (u32(zero.value, 4) !== 0) {
        status = "partial";
        limitations.push(
          `${dialect.label} extended table numbering section zero is not SHT_NULL`,
        );
        if (sectionExtended) sectionCount = null;
        if (programExtended) programCount = null;
      } else {
        if (sectionExtended) {
          const count = numeric(
            uint(zero.value, bits === 32 ? 20 : 32),
            "extended section count",
          );
          if (count.ok) sectionCount = count.value;
          else {
            sectionCount = null;
            status = "partial";
            limitations.push(count.error);
          }
        }
        if (programExtended)
          programCount = u32(zero.value, bits === 32 ? 28 : 44);
      }
    }
  }
  const tables: ElfAttributesInspection<V, M>["tables"] = [];
  const sources: ElfAttributesInspection<V, M>["sources"] = [];
  let remaining = budget;
  const streamSource = async (
    offset: number,
    length: number,
    capture: boolean,
  ): Promise<
    Result<
      { sha256: string; first: number | null; bytes: Buffer | undefined },
      string
    >
  > => {
    const hash = createHash("sha256");
    const retained = capture ? Buffer.alloc(length) : undefined;
    const window = Buffer.allocUnsafe(
      Math.min(WINDOW_BYTES, Math.max(1, length)),
    );
    let position = 0;
    let first: number | null = null;
    while (position < length) {
      checkCancelled();
      const observed = await handle.read(
        window,
        0,
        Math.min(window.length, length - position),
        offset + position,
      );
      checkCancelled();
      if (observed.bytesRead === 0)
        return err(
          `${dialect.label} attribute source changed or ended during streaming inspection`,
        );
      if (first === null) first = window[0]!;
      const chunk = window.subarray(0, observed.bytesRead);
      hash.update(chunk);
      retained?.set(chunk, position);
      position += observed.bytesRead;
    }
    return ok({ sha256: hash.digest("hex"), first, bytes: retained });
  };
  for (const table of [
    {
      kind: "section" as const,
      fileOffset: sectionOffset.value,
      entryBytes: sectionSize,
      stride: sectionStride,
      declared: sectionCount,
      extendedNumbering: sectionExtended,
    },
    {
      kind: "program" as const,
      fileOffset: programOffset.value,
      entryBytes: programSize,
      stride: programStride,
      declared: programCount,
      extendedNumbering: programExtended,
    },
  ]) {
    const coverage = {
      kind: table.kind,
      fileOffset: table.fileOffset,
      entryBytes: table.entryBytes,
      declared: table.declared,
      examined: 0,
      extendedNumbering: table.extendedNumbering,
    };
    tables.push(coverage);
    if (table.declared === 0) {
      if (table.fileOffset !== 0) {
        status = "partial";
        limitations.push(
          `${dialect.label} ${table.kind} table has an offset but no declared entries`,
        );
      }
      continue;
    }
    if (
      table.declared === null ||
      table.fileOffset < headerSize ||
      table.stride !== table.entryBytes
    ) {
      status = "partial";
      limitations.push(
        `${dialect.label} ${table.kind} table has unavailable numbering, offset or entry-size coverage; its attributes remain unknown`,
      );
      continue;
    }
    const available = Math.max(
      0,
      Math.floor((fileSize - table.fileOffset) / table.entryBytes),
    );
    const count = Math.min(table.declared, available);
    if (count < table.declared) {
      status = "partial";
      limitations.push(
        `${dialect.label} ${table.kind} table extends beyond the captured file: ${count} of ${table.declared} complete headers are available`,
      );
    }
    for (let index = 0; index < count; index++) {
      checkCancelled();
      const entry = await read(
        table.fileOffset + index * table.entryBytes,
        table.entryBytes,
        `${table.kind} header ${index}`,
      );
      if (!entry.ok) return entry;
      coverage.examined++;
      const expectedType =
        table.kind === "section" ? dialect.sectionType : dialect.programType;
      if (
        expectedType === undefined ||
        u32(entry.value, table.kind === "section" ? 4 : 0) !== expectedType
      )
        continue;
      const declaredSectionFlags =
        table.kind === "section" ? uint(entry.value, 8) : undefined;
      const compressed =
        declaredSectionFlags !== undefined &&
        (declaredSectionFlags & 0x800n) !== 0n;
      const sectionFlags =
        dialect.inspectSectionFlags || compressed
          ? declaredSectionFlags
          : undefined;
      const encodingIssue = {
        kind: "unqualified" as const,
        fileOffset: Number.MAX_SAFE_INTEGER,
        reason:
          "SHF_COMPRESSED attribute source retains its physical bytes and flags; decompressed attribute declarations are unavailable",
      };
      // Ordinary RISC-V sources keep their established charge and JSON shape.
      // Newly inspected encoded sources reserve flags/encoding facts as well.
      const sourceCharge =
        sourceRepresentationBytes +
        (compressed
          ? JSON.stringify(encodingIssue).length * 3 +
            (dialect.inspectSectionFlags
              ? 0
              : JSON.stringify({ sectionFlags: "18446744073709551615" })
                  .length * 3)
          : 0);
      if (remaining < sourceCharge) {
        status = "partial";
        limitations.push(
          `${dialect.label} ${table.kind} attribute source at header ${index} was recognized but cannot be retained within the caller's representation capacity; later headers remain unexamined`,
        );
        break;
      }
      remaining -= sourceCharge;
      const offset = numeric(
        uint(
          entry.value,
          table.kind === "section"
            ? bits === 32
              ? 16
              : 24
            : bits === 32
              ? 4
              : 8,
        ),
        "attribute file offset",
      );
      if (!offset.ok) return offset;
      const size = numeric(
        uint(
          entry.value,
          table.kind === "section"
            ? bits === 32
              ? 20
              : 32
            : bits === 32
              ? 16
              : 32,
        ),
        "attribute byte length",
      );
      if (!size.ok) return size;
      const sourceBytes = Math.max(
        0,
        Math.min(size.value, fileSize - offset.value),
      );
      const truncated = sourceBytes !== size.value;
      const rawCharge = sourceBytes * 7;
      const capture =
        !truncated && Number.isSafeInteger(rawCharge) && rawCharge <= remaining;
      const streamed = await streamSource(offset.value, sourceBytes, capture);
      if (!streamed.ok) return streamed;
      let interpretation = {
        parseStatus: "partial" as "complete" | "partial",
        formatVersion: compressed ? null : streamed.value.first,
        vendors: [] as ElfAttributesInspection<
          V,
          M
        >["sources"][number]["vendors"],
        issues: [] as ElfAttributesInspection<
          V,
          M
        >["sources"][number]["issues"],
      };
      let captured: ElfAttributesInspection<V, M>["sources"][number]["capture"];
      if (streamed.value.bytes !== undefined) {
        remaining -= rawCharge;
        if (!compressed) {
          const parsed = dialect.parsePayload(
            streamed.value.bytes,
            metadata.byteOrder,
            { fileOffset: offset.value, representationBudgetBytes: remaining },
          );
          if (!parsed.ok) return parsed;
          interpretation = parsed.value.section;
          remaining -= parsed.value.representationBytes;
        }
        captured = {
          kind: "complete",
          rawHex: streamed.value.bytes.toString("hex"),
        };
      } else {
        const reason = truncated
          ? "Declared attribute source extends beyond the captured file; digest covers sourceBytes only"
          : "Attribute source is retained by range and digest because complete raw hex exceeds the caller's representation capacity";
        interpretation.issues.push({
          kind: truncated ? "malformed" : "capacity",
          fileOffset: offset.value,
          reason,
        });
        captured = { kind: "source-range", reason };
      }
      if (compressed)
        interpretation.issues.push({
          ...encodingIssue,
          fileOffset: offset.value,
        });
      if (interpretation.parseStatus === "partial") status = "partial";
      sources.push({
        origin: { kind: table.kind, index },
        fileOffset: offset.value,
        size: size.value,
        sourceBytes,
        sha256: streamed.value.sha256,
        ...(sectionFlags === undefined
          ? {}
          : { sectionFlags: sectionFlags.toString() }),
        capture: captured,
        ...interpretation,
      });
    }
  }
  return ok({
    status,
    representation: {
      capacityBytes: budget,
      retainedChargeBytes: budget - remaining,
    },
    tables,
    sources,
    limitations,
  });
};
