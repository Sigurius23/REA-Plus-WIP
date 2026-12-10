import { setImmediate } from "node:timers/promises";
import type { ByteSource } from "../../domain/byteSource.js";
import { AnalysisResourceConstraintError } from "../../domain/analysisErrorCore.js";
import {
  PE_UNWIND_STATE_BYTES_PER_ENTRY,
  PE_X64_RUNTIME_FUNCTION_BYTES as ENTRY_BYTES,
  type InspectPeUnwindRangesInput,
  type PeUnwindEntry,
  type PeUnwindRanges,
} from "../../domain/native/peUnwindRanges.js";
import {
  readPeImageSource,
  readPeSource,
  type PeImageSource,
} from "./PeImageSource.js";
import { createPeRvaFileMap } from "./PeRvaFileMap.js";
import { peFailure } from "./PeResourceLayout.js";
const READ_WINDOW_BYTES = 65536,
  YIELD_EVERY = 4096;
const UNW_FLAG_EHANDLER = 1,
  UNW_FLAG_UHANDLER = 2,
  UNW_FLAG_CHAININFO = 4,
  RUNTIME_FUNCTION_INDIRECT = 1,
  UNWIND_HEADER_BYTES = 4;
const hex = (value: number | bigint) => `0x${value.toString(16)}`;
const cooperative = async (signal?: AbortSignal) => {
  await setImmediate();
  signal?.throwIfAborted();
};
function budgetFailure(
  parameter: string,
  maximum: number,
  required: number,
): never {
  throw new AnalysisResourceConstraintError(
    "inspect_pe_unwind_ranges",
    parameter === "max_entries" || parameter === "max_read_bytes"
      ? "cpu"
      : "memory",
    `${parameter} does not admit the required PE unwind work.`,
    { parameter, maximum, required },
    {
      remediationAction: `Raise ${parameter} (CLI --${parameter.replaceAll("_", "-")}) or choose smaller metadata. Every admitted entry is scanned independently of the page; unchanged scan limits reproduce the refusal. For max_output_bytes, a smaller returned limit can reduce output demand.`,
    },
  );
}
function windowedReader(source: ByteSource, signal?: AbortSignal) {
  let start = -1,
    window: Buffer = Buffer.alloc(0);
  return async (offset: number, length: number): Promise<Buffer | null> => {
    if (offset < 0 || length < 0 || offset > source.size - length) return null;
    if (
      start < 0 ||
      offset < start ||
      offset + length > start + window.length
    ) {
      start = offset;
      window = await readPeSource(
        source,
        offset,
        Math.min(Math.max(READ_WINDOW_BYTES, length), source.size - offset),
        signal,
      );
    }
    return window.subarray(offset - start, offset - start + length);
  };
}
const KIND_PRIMARY = 0;
const KIND_CHAINED = 1;
const KIND_UNKNOWN = 2;
const KINDS = ["primary", "chained", "unknown"] as const;

const ISSUES = [
  "empty_range",
  "unsorted",
  "overlaps_previous",
  "unwind_unmapped",
  "unwind_version_unknown",
  "unwind_codes_unmapped",
  "chain_parent_missing",
  "chain_parent_mismatch",
  "chain_cycle",
  "chain_primary_unknown",
  "unwind_flags_unknown",
  "unwind_flags_conflict",
  "unwind_unaligned",
] as const satisfies readonly PeUnwindEntry["issues"][number][];
const issueBit = (issue: (typeof ISSUES)[number]): number =>
  1 << ISSUES.indexOf(issue);

/** Decoded table state, kept in typed arrays sized by the declared entry count. */
interface Table {
  readonly count: number;
  readonly headerOffset: Float64Array;
  readonly headerWord: Uint32Array;
  readonly parentOffset: Float64Array;
  readonly parentMatches: Uint32Array;
  readonly order: Uint32Array;
  readonly scratch: Uint32Array;
  readonly histogram: Uint32Array;
  readonly visited: Uint8Array;
  readonly path: Int32Array;
  readonly begin: Uint32Array;
  readonly end: Uint32Array;
  readonly unwind: Uint32Array;
  readonly kind: Uint8Array;
  readonly version: Int8Array;
  readonly flags: Int8Array;
  readonly codes: Int16Array;
  readonly hasParent: Uint8Array;
  readonly parentBegin: Uint32Array;
  readonly parentEnd: Uint32Array;
  readonly parentUnwind: Uint32Array;
  readonly parentIndex: Int32Array;
  readonly primary: Int32Array;
  readonly issues: Uint16Array;
}

const allocateTable = (count: number): Table => ({
  count,
  headerOffset: new Float64Array(count).fill(-1),
  headerWord: new Uint32Array(count),
  parentOffset: new Float64Array(count).fill(-1),
  parentMatches: new Uint32Array(count),
  order: new Uint32Array(count),
  scratch: new Uint32Array(count),
  histogram: new Uint32Array(count ? 256 : 0),
  visited: new Uint8Array(count),
  path: new Int32Array(count),
  begin: new Uint32Array(count),
  end: new Uint32Array(count),
  unwind: new Uint32Array(count),
  kind: new Uint8Array(count),
  version: new Int8Array(count).fill(-1),
  flags: new Int8Array(count).fill(-1),
  codes: new Int16Array(count).fill(-1),
  hasParent: new Uint8Array(count),
  parentBegin: new Uint32Array(count),
  parentEnd: new Uint32Array(count),
  parentUnwind: new Uint32Array(count),
  parentIndex: new Int32Array(count).fill(-1),
  primary: new Int32Array(count).fill(-1),
  issues: new Uint16Array(count),
});

/** Read one entry's UNWIND_INFO, or the RUNTIME_FUNCTION an indirect RVA names. */
interface UnwindContext {
  readonly table: Table;
  readonly directoryOffset: number;
  readonly lookup: ReturnType<typeof createPeRvaFileMap>;
  readonly read: ReturnType<typeof windowedReader>;
}

const decodeUnwind = async (
  { table, lookup, read }: UnwindContext,
  index: number,
): Promise<void> => {
  const rva = table.unwind[index]!;
  if ((rva - (rva % 2)) % 4 !== 0) {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_unaligned");
    return;
  }
  const fileOffset = (target: number, bytes: number): number | undefined =>
    lookup(target, bytes)?.offset;
  const setParent = (bytes: Buffer, offset: number): void => {
    table.parentOffset[index] = offset;
    table.hasParent[index] = 1;
    table.parentBegin[index] = bytes.readUInt32LE(0);
    table.parentEnd[index] = bytes.readUInt32LE(4);
    table.parentUnwind[index] = bytes.readUInt32LE(8);
  };
  const unmapped = (): void => {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_unmapped");
  };
  if ((rva & RUNTIME_FUNCTION_INDIRECT) !== 0) {
    // `>>> 0` keeps RVAs at or above 0x80000000 unsigned.
    const target = (rva & ~RUNTIME_FUNCTION_INDIRECT) >>> 0;
    const offset = fileOffset(target, ENTRY_BYTES);
    const bytes = offset === undefined ? null : await read(offset, ENTRY_BYTES);
    if (bytes === null) return unmapped();
    table.kind[index] = KIND_CHAINED;
    setParent(bytes, offset!);
    return;
  }
  const offset = fileOffset(rva, UNWIND_HEADER_BYTES);
  const header =
    offset === undefined ? null : await read(offset, UNWIND_HEADER_BYTES);
  if (offset === undefined || header === null) return unmapped();
  table.headerOffset[index] = offset;
  table.headerWord[index] = header.readUInt32LE(0);
  const version = header.readUInt8(0) & 0x7;
  const flags = header.readUInt8(0) >> 3;
  const codes = header.readUInt8(2);
  table.version[index] = version;
  table.flags[index] = flags;
  table.codes[index] = codes;
  if (version !== 1 && version !== 2) {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_version_unknown");
    return;
  }
  if (flags & ~7) {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_flags_unknown");
    return;
  }
  if (flags & 4 && flags & 3) {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_flags_conflict");
    return;
  }
  // The declared code array must be file-backed too, though it is not evaluated.
  const chained = UNWIND_HEADER_BYTES + 2 * ((codes + 1) & ~1);
  if (fileOffset(rva, chained) === undefined) {
    table.kind[index] = KIND_UNKNOWN;
    table.issues[index]! |= issueBit("unwind_codes_unmapped");
    return;
  }
  if ((flags & UNW_FLAG_CHAININFO) === 0) {
    table.kind[index] = KIND_PRIMARY;
    return;
  }
  // The chained RUNTIME_FUNCTION follows the code array, padded to an even count.
  const parentOffset = fileOffset(rva + chained, ENTRY_BYTES);
  const parent =
    parentOffset === undefined ? null : await read(parentOffset, ENTRY_BYTES);
  if (parent === null) return unmapped();
  table.kind[index] = KIND_CHAINED;
  setParent(parent, parentOffset!);
};

/** Stable LSD radix passes have explicit typed workspace, no recursion or boxed sorting arrays. */
const orderBy = async (
  table: Table,
  keys: readonly ((index: number) => number)[],
  signal?: AbortSignal,
): Promise<Uint32Array> => {
  let input = table.order,
    output = table.scratch;
  for (let i = 0; i < table.count; i++) input[i] = i;
  if (table.count < 2) return input;
  for (const key of keys)
    for (let shift = 0; shift < 32; shift += 8) {
      const bins = table.histogram;
      bins.fill(0);
      for (let i = 0; i < table.count; i++) {
        if (i % YIELD_EVERY === 0) await cooperative(signal);
        const b = (key(input[i]!) >>> shift) & 255;
        bins[b] = bins[b]! + 1;
      }
      let total = 0;
      for (let i = 0; i < 256; i++) {
        const n = bins[i]!;
        bins[i] = total;
        total += n;
      }
      for (let i = 0; i < table.count; i++) {
        if (i % YIELD_EVERY === 0) await cooperative(signal);
        const index = input[i]!,
          b = (key(index) >>> shift) & 255;
        output[bins[b]!] = index;
        bins[b] = bins[b]! + 1;
      }
      const swap = input;
      input = output;
      output = swap;
    }
  return input;
};

/** First position whose record is not below (begin, end, unwind). */
const lowerBound = (
  table: Table,
  order: Uint32Array,
  { begin, end, unwind }: { begin: number; end: number; unwind: number },
): number => {
  let low = 0;
  let high = table.count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const at = order[middle]!;
    const below =
      table.begin[at]! < begin ||
      (table.begin[at] === begin &&
        (table.end[at]! < end ||
          (table.end[at] === end && table.unwind[at]! < unwind)));
    if (below) low = middle + 1;
    else high = middle;
  }
  return low;
};

/**
 * Lowest index of the entry that is exactly the named RUNTIME_FUNCTION
 * (begin, end and unwind RVAs). -2 when entries share its begin RVA but none
 * matches the whole record; -1 when no entry begins there.
 */
const indexOfRecord = (
  table: Table,
  order: Uint32Array,
  index: number,
): number => {
  const begin = table.parentBegin[index]!;
  const end = table.parentEnd[index]!;
  const unwind = table.parentUnwind[index]!;
  const exact = lowerBound(table, order, { begin, end, unwind });
  const candidate = order[exact];
  if (
    candidate !== undefined &&
    table.begin[candidate] === begin &&
    table.end[candidate] === end &&
    table.unwind[candidate] === unwind
  ) {
    let low = exact,
      high = table.count;
    while (low < high) {
      const middle = Math.floor((low + high) / 2),
        at = order[middle]!;
      const sameOrBelow =
        table.begin[at]! < begin ||
        (table.begin[at] === begin &&
          (table.end[at]! < end ||
            (table.end[at] === end && table.unwind[at]! <= unwind)));
      if (sameOrBelow) low = middle + 1;
      else high = middle;
    }
    table.parentMatches[index] = low - exact;
    return candidate;
  }
  const first = order[lowerBound(table, order, { begin, end: 0, unwind: 0 })];
  return first !== undefined && table.begin[first] === begin ? -2 : -1;
};

/** Parent lookups and memoized three-color walks stay bounded by table size, not an arbitrary depth. */
const resolveChains = async (
  context: UnwindContext,
  signal?: AbortSignal,
): Promise<void> => {
  const { table, directoryOffset } = context;
  const order = await orderBy(
    table,
    [(i) => table.unwind[i]!, (i) => table.end[i]!, (i) => table.begin[i]!],
    signal,
  );
  for (let i = 0; i < table.count; i++) {
    if (i % YIELD_EVERY === 0) await cooperative(signal);
    if (!table.hasParent[i]) continue;
    let parent = indexOfRecord(table, order, i);
    if (parent === -2) table.issues[i]! |= issueBit("chain_parent_mismatch");
    const physical = (table.parentOffset[i]! - directoryOffset) / ENTRY_BYTES;
    if (
      Number.isInteger(physical) &&
      physical >= 0 &&
      physical < table.count &&
      table.begin[physical] === table.parentBegin[i] &&
      table.end[physical] === table.parentEnd[i] &&
      table.unwind[physical] === table.parentUnwind[i]
    )
      parent = physical;
    table.parentIndex[i] = Math.max(parent, -1);
  }
  const failureMask =
    issueBit("chain_cycle") |
    issueBit("chain_parent_missing") |
    issueBit("chain_parent_mismatch") |
    issueBit("chain_primary_unknown");
  let work = 0;
  for (let index = 0; index < table.count; index++) {
    if (table.visited[index] === 2) continue;
    let current = index,
      used = 0,
      primary = -1,
      failure = 0;
    while (true) {
      if (++work % YIELD_EVERY === 0) await cooperative(signal);
      if (table.visited[current] === 2) {
        primary = table.primary[current]!;
        failure =
          table.kind[current] === KIND_UNKNOWN
            ? issueBit("chain_primary_unknown")
            : table.issues[current]! & failureMask;
        break;
      }
      if (table.visited[current] === 1) {
        failure = issueBit("chain_cycle");
        break;
      }
      table.visited[current] = 1;
      table.path[used++] = current;
      if (table.kind[current] === KIND_PRIMARY) {
        primary = current;
        break;
      }
      if (table.kind[current] === KIND_UNKNOWN) {
        failure = issueBit("chain_primary_unknown");
        break;
      }
      const parent = table.parentIndex[current]!;
      if (parent < 0) {
        failure =
          table.issues[current]! & issueBit("chain_parent_mismatch") ||
          issueBit("chain_parent_missing");
        break;
      }
      current = parent;
    }
    while (used) {
      const at = table.path[--used]!;
      table.primary[at] = primary;
      if (table.kind[at] === KIND_CHAINED) table.issues[at]! |= failure;
      table.visited[at] = 2;
    }
  }
};

const flagNames = (flags: number): PeUnwindEntry["unwind_flags"] =>
  flags < 0
    ? null
    : [
        ...((flags & UNW_FLAG_EHANDLER) !== 0 ? (["ehandler"] as const) : []),
        ...((flags & UNW_FLAG_UHANDLER) !== 0 ? (["uhandler"] as const) : []),
        ...((flags & UNW_FLAG_CHAININFO) !== 0 ? (["chaininfo"] as const) : []),
      ];

const entryAt = (
  table: Table,
  index: number,
  directoryOffset: number,
): PeUnwindEntry => {
  const parentIndex = table.parentIndex[index]!;
  const primary = table.primary[index]!;
  const version = table.version[index]!;
  const codes = table.codes[index]!;
  return {
    index,
    source: { offset: directoryOffset + index * ENTRY_BYTES, bytes: 12 },
    unwind_header:
      table.headerOffset[index]! < 0
        ? null
        : {
            offset: table.headerOffset[index]!,
            bytes: 4,
            hex: Buffer.from([
              table.headerWord[index]! & 255,
              (table.headerWord[index]! >>> 8) & 255,
              (table.headerWord[index]! >>> 16) & 255,
              table.headerWord[index]! >>> 24,
            ]).toString("hex"),
          },
    unwind_raw_flags: table.flags[index]! < 0 ? null : table.flags[index]!,
    begin_rva: hex(table.begin[index]!),
    end_rva: hex(table.end[index]!),
    unwind_rva: hex(table.unwind[index]!),
    kind: KINDS[table.kind[index]!]!,
    unwind_version: version < 0 ? null : version,
    unwind_flags:
      version === 1 || version === 2 ? flagNames(table.flags[index]!) : null,
    unwind_code_count:
      (version === 1 || version === 2) && codes >= 0 ? codes : null,
    parent:
      table.hasParent[index] === 1
        ? {
            begin_rva: hex(table.parentBegin[index]!),
            end_rva: hex(table.parentEnd[index]!),
            unwind_rva: hex(table.parentUnwind[index]!),
            index: parentIndex < 0 ? null : parentIndex,
            matching_entries: table.parentMatches[index]!,
            resolution_basis:
              parentIndex < 0
                ? "unresolved"
                : table.parentOffset[index] ===
                    directoryOffset + parentIndex * ENTRY_BYTES
                  ? "table-record-address"
                  : "descriptor-values",
            source: { offset: table.parentOffset[index]!, bytes: 12 },
          }
        : null,
    primary_index: primary < 0 ? null : primary,
    issues: ISSUES.filter(
      (issue) => (table.issues[index]! & issueBit(issue)) !== 0,
    ),
  };
};

const selected = (
  table: Table,
  index: number,
  kind: InspectPeUnwindRangesInput["kind"],
): boolean =>
  kind === "all" ||
  (kind === "issues"
    ? table.issues[index] !== 0
    : table.kind[index] === (kind === "primary" ? KIND_PRIMARY : KIND_CHAINED));

/** Whole table framing precedes unwind traversal and chain linking. */
async function decodeEntries(context: UnwindContext, signal?: AbortSignal) {
  const { table, directoryOffset, read } = context;
  for (let first = 0; first < table.count; first += 4096) {
    await cooperative(signal);
    const count = Math.min(4096, table.count - first),
      bytes = await read(directoryOffset + first * 12, count * 12);
    if (bytes === null)
      return peFailure("Exception directory entry bytes leave their source.");
    for (let i = 0; i < count; i++) {
      const index = first + i,
        at = i * 12,
        begin = bytes.readUInt32LE(at),
        end = bytes.readUInt32LE(at + 4);
      table.begin[index] = begin;
      table.end[index] = end;
      table.unwind[index] = bytes.readUInt32LE(at + 8);
      if (end <= begin) table.issues[index]! |= issueBit("empty_range");
      if (index > 0) {
        if (begin < table.begin[index - 1]!)
          table.issues[index]! |= issueBit("unsorted");
        if (begin < table.end[index - 1]! && end > table.begin[index - 1]!)
          table.issues[index]! |= issueBit("overlaps_previous");
      }
    }
  }
  const order = await orderBy(
    table,
    [(i) => table.unwind[i]! - (table.unwind[i]! % 2)],
    signal,
  );
  for (let i = 0; i < table.count; i++) {
    if (i % YIELD_EVERY === 0) await cooperative(signal);
    await decodeUnwind(context, order[i]!);
  }
}
const commonLimitations = [
  "Only x64 RUNTIME_FUNCTION entries and version1/2 UNWIND_INFO framing are decoded. Unwind codes are counted, not evaluated; handler/frame semantics and runtime stack unwinding are unknown.",
  "Leaf functions can have no entry. These are exception-metadata range declarations, not complete function discovery or proof of execution.",
  "RVA spans require a single unique declared header/section owner with initialized source bytes; overlap, zero-fill and cross-owner spans are not silently resolved.",
  "Chains repeat actual table nodes to establish cycles, with memoized bounded workspace. Embedded descriptors use the lowest exactly equivalent table index; matching_entries preserves aliases. A descriptor physically in the table selects that exact row.",
];
function emptyReport(
  image: PeImageSource,
  artifact: PeUnwindRanges["artifact"],
  input: InspectPeUnwindRangesInput,
  status: "absent" | "unsupported_machine",
  directory: ReturnType<PeImageSource["directory"]>,
): PeUnwindRanges {
  const unavailable = status === "unsupported_machine";
  return {
    artifact,
    format: image.format,
    machine: image.machine,
    image_base: hex(image.image_base),
    address_space: "rva",
    exception_directory: {
      status,
      rva: directory ? hex(directory.rva) : null,
      size: directory?.size ?? null,
      file_offset: null,
      section: null,
      section_index: null,
      source: directory ? { offset: directory.source_offset, bytes: 8 } : null,
    },
    coverage: {
      status: unavailable ? "unavailable" : "complete",
      total_entries: unavailable ? null : 0,
      primary_entries: unavailable ? null : 0,
      chained_entries: unavailable ? null : 0,
      unknown_entries: unavailable ? null : 0,
      entries_with_issues: unavailable ? null : 0,
      trailing_bytes: unavailable ? null : 0,
    },
    page: {
      kind: input.kind,
      offset: input.offset,
      limit: input.limit,
      returned: 0,
      total: unavailable ? null : 0,
      next_offset: null,
    },
    entries: [],
    header_anomalies: image.anomalies,
    limitations: [
      ...commonLimitations,
      unavailable
        ? "The declared directory is retained, but this machine uses an unimplemented entry format; counts and decoded coverage are unavailable."
        : "No exception directory is declared; this does not establish that the image contains no functions or other unwind formats.",
    ],
  };
}
/** Stream a stable source, retain all encoded declarations, and return a selected page. */
export async function parsePeUnwindRanges(
  source: ByteSource,
  artifact: PeUnwindRanges["artifact"],
  input: InspectPeUnwindRangesInput,
  signal?: AbortSignal,
): Promise<PeUnwindRanges> {
  let readBytes = 0;
  const bounded: ByteSource = {
    size: source.size,
    readRange: async (offset, length) => {
      if (readBytes > input.max_read_bytes - length)
        budgetFailure(
          "max_read_bytes",
          input.max_read_bytes,
          readBytes + length,
        );
      readBytes += length;
      return source.readRange(offset, length);
    },
  };
  const image = await readPeImageSource(bounded, signal),
    directory = image.directory(3, "exception");
  if (!directory || (directory.rva === 0 && directory.size === 0))
    return emptyReport(image, artifact, input, "absent", directory);
  if (image.machine !== 0x8664)
    return emptyReport(
      image,
      artifact,
      input,
      "unsupported_machine",
      directory,
    );
  if (image.format !== "pe32-plus")
    return peFailure("x64 exception metadata requires PE32+ optional headers.");
  if (!directory.rva || !directory.size)
    return peFailure(
      "PE exception directory declares a zero RVA or size while the other field is nonzero.",
    );
  const lookup = createPeRvaFileMap(image, source.size),
    mapped = lookup(directory.rva, directory.size);
  if (!mapped)
    return peFailure(
      "PE exception directory lacks one unambiguous initialized file-backed RVA owner.",
    );
  const count = Math.floor(directory.size / 12);
  if (count > input.max_entries)
    budgetFailure("max_entries", input.max_entries, count);
  const required = count ? count * PE_UNWIND_STATE_BYTES_PER_ENTRY + 1024 : 0;
  if (required > input.max_table_bytes)
    budgetFailure("max_table_bytes", input.max_table_bytes, required);
  const table = allocateTable(count),
    context: UnwindContext = {
      table,
      directoryOffset: mapped.offset,
      lookup,
      read: windowedReader(bounded, signal),
    };
  await decodeEntries(context, signal);
  await resolveChains(context, signal);
  const entries: PeUnwindEntry[] = [];
  let primary = 0,
    chained = 0,
    unknown = 0,
    issues = 0,
    total = 0,
    output = 0;
  for (let i = 0; i < count; i++) {
    if (i % YIELD_EVERY === 0) await cooperative(signal);
    if (table.kind[i] === KIND_PRIMARY) primary++;
    else if (table.kind[i] === KIND_CHAINED) chained++;
    else unknown++;
    if (table.issues[i]) issues++;
    if (!selected(table, i, input.kind)) continue;
    if (total >= input.offset && entries.length < input.limit) {
      const row = entryAt(table, i, mapped.offset),
        bytes = Buffer.byteLength(JSON.stringify(row));
      if (output > input.max_output_bytes - bytes)
        budgetFailure(
          "max_output_bytes",
          input.max_output_bytes,
          output + bytes,
        );
      output += bytes;
      entries.push(row);
    }
    total++;
  }
  const trailing = directory.size % 12,
    end = input.offset + entries.length;
  return {
    artifact,
    format: image.format,
    machine: image.machine,
    image_base: hex(image.image_base),
    address_space: "rva",
    exception_directory: {
      status: "present",
      rva: hex(directory.rva),
      size: directory.size,
      file_offset: mapped.offset,
      section: mapped.section,
      section_index: mapped.section_index,
      source: { offset: directory.source_offset, bytes: 8 },
    },
    coverage: {
      status: unknown || issues || trailing ? "partial" : "complete",
      total_entries: count,
      primary_entries: primary,
      chained_entries: chained,
      unknown_entries: unknown,
      entries_with_issues: issues,
      trailing_bytes: trailing,
    },
    page: {
      kind: input.kind,
      offset: input.offset,
      limit: input.limit,
      returned: entries.length,
      total,
      next_offset: entries.length && end < total ? end : null,
    },
    entries,
    header_anomalies: image.anomalies,
    limitations: [
      ...commonLimitations,
      ...(trailing
        ? [
            "Trailing exception-directory bytes shorter than12 are not decoded as entries.",
          ]
        : []),
    ],
  };
}
