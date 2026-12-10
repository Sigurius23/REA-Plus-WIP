import type { ByteSource } from "../../domain/byteSource.js";
import type { PeOverlay } from "../../domain/native/peOverlay.js";
import { peFailure } from "./PeResourceLayout.js";

/** Exact bounded positional access; the caller owns the descriptor and work budget. */
export const readPeSource = async (
  source: ByteSource,
  offset: number,
  size: number,
  signal?: AbortSignal,
): Promise<Buffer> => {
  signal?.throwIfAborted();
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(size) ||
    offset < 0 ||
    size < 0 ||
    offset > source.size - size
  )
    return peFailure(`PE range ${offset} + ${size} leaves the artifact.`);
  const b = await source.readRange(offset, size);
  if (b.length !== size) return peFailure("Incomplete PE source read.");
  return b;
};
export interface PeSourceSection {
  index: number;
  name: string;
  name_hex: string;
  virtual_address: number;
  virtual_size: number;
  raw_offset: number;
  raw_size: number;
  characteristics: number;
}
/** Shared framing only; each inspector owns the meaning and admission of referenced ranges. */
export async function readPeImageSource(
  source: ByteSource,
  signal?: AbortSignal,
) {
  const read = (offset: number, size: number) =>
    readPeSource(source, offset, size, signal);
  const dos = await read(0, 64);
  if (dos.readUInt16LE(0) !== 0x5a4d)
    return peFailure("Expected an MZ PE image.");
  const pe = dos.readUInt32LE(60),
    coff = await read(pe, 24);
  if (coff.readUInt32LE(0) !== 0x4550)
    return peFailure("Expected a PE signature.");
  const count = coff.readUInt16LE(6),
    optionalSize = coff.readUInt16LE(20),
    optional = await read(pe + 24, optionalSize);
  if (optionalSize < 64) return peFailure("Truncated PE optional header.");
  const magic = optional.readUInt16LE(0);
  if (magic !== 0x10b && magic !== 0x20b)
    return peFailure("Unsupported PE optional header magic.");
  const countAt = magic === 0x10b ? 92 : 108,
    dirsAt = countAt + 4;
  if (optionalSize < dirsAt) return peFailure("Truncated PE directory count.");
  const directoryCount = optional.readUInt32LE(countAt),
    available = Math.floor((optionalSize - dirsAt) / 8),
    anomalies: PeOverlay["header_anomalies"] = [];
  if (directoryCount > available)
    anomalies.push({
      kind: "directory-count-exceeds-header",
      declared_count: directoryCount,
      available_count: available,
      field_offset: pe + 24 + countAt,
    });
  const headers = optional.readUInt32LE(60),
    tableAt = pe + 24 + optionalSize,
    table = await read(tableAt, count * 40);
  if (headers < tableAt + table.length || headers > source.size)
    return peFailure("Invalid PE SizeOfHeaders.");
  function* sections(): Generator<PeSourceSection> {
    for (let index = 0; index < count; index++) {
      signal?.throwIfAborted();
      const at = index * 40,
        name = table.subarray(at, at + 8),
        zero = name.indexOf(0);
      yield {
        index,
        name: name.subarray(0, zero < 0 ? 8 : zero).toString("latin1"),
        name_hex: name.toString("hex"),
        virtual_address: table.readUInt32LE(at + 12),
        virtual_size: table.readUInt32LE(at + 8),
        raw_offset: table.readUInt32LE(at + 20),
        raw_size: table.readUInt32LE(at + 16),
        characteristics: table.readUInt32LE(at + 36),
      };
    }
  }
  return {
    format: magic === 0x10b ? ("pe32" as const) : ("pe32-plus" as const),
    machine: coff.readUInt16LE(4),
    image_base:
      magic === 0x10b
        ? BigInt(optional.readUInt32LE(28))
        : optional.readBigUInt64LE(24),
    headers,
    count,
    sections,
    anomalies,
    file_alignment: optional.readUInt32LE(36),
    section_alignment: optional.readUInt32LE(32),
    directory(index: number, label: string) {
      if (directoryCount <= index) return undefined;
      if (index >= available)
        return peFailure(
          `The declared ${label} directory leaves the optional header.`,
        );
      const at = dirsAt + 8 * index;
      return {
        rva: optional.readUInt32LE(at),
        size: optional.readUInt32LE(at + 4),
        source_offset: pe + 24 + at,
      };
    },
  };
}
export type PeImageSource = Awaited<ReturnType<typeof readPeImageSource>>;
