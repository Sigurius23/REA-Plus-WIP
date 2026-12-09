import { setImmediate } from "node:timers/promises";
import type { ByteSource } from "../../domain/byteSource.js";
import {
  readFatSliceDeclarations,
  validateFatSlice,
} from "../../domain/apple/machoContainer.js";
import {
  MACHO_DICE_KINDS,
  MACHO_FUNCTION_START_ISSUES,
  type InspectMachoFunctionStartsInput,
  type MachoFunctionStarts,
  type MachoFunctionStart,
  type MachoDataInCode,
} from "../../domain/native/machoFunctionStarts.js";
import {
  indexCoveredRanges,
  indexSmallestSections,
  lookupInterval,
  type SectionSpan,
} from "./MachoAddressIndex.js";

/** A producer-owned refusal with an actionable caller limit or structural/selection reason. */
export class MachoFunctionStartsFailure extends Error {
  constructor(
    message: string,
    readonly kind: "budget" | "malformed" | "unsupported" | "selection",
    readonly field?: string,
    readonly maximum?: number,
    readonly required?: number,
  ) {
    super(message);
  }
}
function bad(message: string): never {
  throw new MachoFunctionStartsFailure(message, "malformed");
}
const hex = (n: bigint): string => `0x${n.toString(16)}`;
const architecture = (cpu: number): MachoFunctionStarts["architecture"] =>
  (({
    7: "x86",
    16777223: "x86_64",
    12: "arm",
    16777228: "arm64",
    33554444: "arm64",
    18: "powerpc",
    16777234: "powerpc",
  })[cpu] as MachoFunctionStarts["architecture"]) ?? null;
interface Segment {
  name: string;
  address: bigint;
  size: bigint;
  fileOffset: bigint;
  fileSize: bigint;
  flags: number;
  executable: boolean;
}
interface Table {
  count: number;
  misSized: number;
  declarations: { offset: number; size: number }[];
  first: { offset: number; size: number } | null;
}
const emptyTable = (): Table => ({
  count: 0,
  misSized: 0,
  declarations: [],
  first: null,
});

/** Parser reads are separately admitted before allocation; the caller owns source identity/cleanup. */
class Reader {
  used = 0;
  metadata = 0;
  constructor(
    readonly source: ByteSource,
    readonly input: InspectMachoFunctionStartsInput,
    readonly signal?: AbortSignal,
  ) {}
  budget(field: keyof InspectMachoFunctionStartsInput, required: number): void {
    const maximum = this.input[field];
    if (typeof maximum === "number" && required > maximum)
      throw new MachoFunctionStartsFailure(
        `${field} admission needs at least ${required} for the next step; a complete total may remain unknown. Unchanged limits reproduce this refusal.`,
        "budget",
        field,
        maximum,
        required,
      );
  }
  admitMetadata(count = 1): void {
    this.budget("max_metadata_entries", this.metadata + count);
    this.metadata += count;
  }
  async read(offset: number, bytes: number): Promise<Buffer> {
    this.signal?.throwIfAborted();
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(bytes) ||
      offset < 0 ||
      bytes < 0 ||
      offset > this.source.size - bytes
    )
      bad("Mach-O structural range lies outside its selected source.");
    this.budget("max_read_bytes", this.used + bytes);
    this.used += bytes;
    const result = await this.source.readRange(offset, bytes);
    if (result.length !== bytes)
      bad("Mach-O structural read was shorter than the admitted source.");
    return result;
  }
  async yield(): Promise<void> {
    await setImmediate();
    this.signal?.throwIfAborted();
  }
}
/** A bounded cache confined to a single selected table; never buffers the whole declaration. */
class Window {
  #at = 0;
  #bytes: Buffer = Buffer.alloc(0);
  constructor(
    readonly reader: Reader,
    readonly start: number,
    readonly size: number,
  ) {}
  async get(offset: number, length: number): Promise<Buffer> {
    if (offset < 0 || offset > this.size - length)
      bad("Mach-O record extends past its framed table.");
    if (offset < this.#at || offset + length > this.#at + this.#bytes.length) {
      this.#at = offset;
      this.#bytes = await this.reader.read(
        this.start + offset,
        Math.min(65536, this.size - offset),
      );
    }
    return this.#bytes.subarray(offset - this.#at, offset - this.#at + length);
  }
  async byte(offset: number): Promise<number> {
    return (await this.get(offset, 1))[0]!;
  }
}
const name = (bytes: Buffer, at: number): string => {
  const raw = bytes.subarray(at, at + 16);
  const zero = raw.indexOf(0);
  return raw.subarray(0, zero < 0 ? 16 : zero).toString("latin1");
};
const u32 = (b: Buffer, at: number, little: boolean): number =>
  little ? b.readUInt32LE(at) : b.readUInt32BE(at);
const u16 = (b: Buffer, at: number, little: boolean): number =>
  little ? b.readUInt16LE(at) : b.readUInt16BE(at);
const word = (b: Buffer, at: number, wide: boolean, little: boolean): bigint =>
  wide
    ? little
      ? b.readBigUInt64LE(at)
      : b.readBigUInt64BE(at)
    : BigInt(u32(b, at, little));
const thin = (head: Buffer) => {
  if (head.length < 4) return null;
  const le = head.readUInt32LE(0),
    be = head.readUInt32BE(0);
  if (le === 0xfeedface || le === 0xfeedfacf)
    return { wide: le === 0xfeedfacf, little: true };
  if (be === 0xfeedface || be === 0xfeedfacf)
    return { wide: be === 0xfeedfacf, little: false };
  return null;
};
async function select(reader: Reader): Promise<{
  offset: number;
  bytes: number;
  selected: MachoFunctionStarts["selected_slice"];
}> {
  const { source, input } = reader;
  const head = await reader.read(0, Math.min(8, source.size));
  if (thin(head)) {
    if (input.architecture !== undefined || input.slice_index !== undefined)
      throw new MachoFunctionStartsFailure(
        "Thin Mach-O needs no universal-slice selector.",
        "selection",
        input.slice_index === undefined ? "architecture" : "slice_index",
      );
    return { offset: 0, bytes: source.size, selected: null };
  }
  const magic = head.length >= 4 ? head.readUInt32BE(0) : 0;
  if (![0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca].includes(magic))
    throw new MachoFunctionStartsFailure(
      "Source is not a thin or universal Mach-O.",
      "unsupported",
    );
  if (head.length < 8) bad("Universal header is truncated.");
  const wide = magic === 0xcafebabf || magic === 0xbfbafeca,
    little = magic === 0xbebafeca || magic === 0xbfbafeca;
  const count = u32(head, 4, little),
    stride = wide ? 32 : 20,
    total = count * stride;
  if (count === 0) bad("Universal architecture table is empty.");
  reader.admitMetadata(count);
  reader.budget("max_structure_bytes", total);
  if (total > source.size - 8)
    bad("Universal architecture table is truncated.");
  // Read only admitted architecture records, with bounded physical I/O.
  const table = new Window(reader, 8, total);
  const declarations = [];
  for (let n = 0; n < count; n++) {
    if (n % 4096 === 0) await reader.yield();
    const raw = await table.get(n * stride, stride);
    const parsed = readFatSliceDeclarations(raw, {
      count: 1,
      wide,
      littleEndian: little,
    });
    if (parsed.status !== "parsed") bad(parsed.reason);
    const entry = { ...parsed.slices[0]!, index: n };
    const reason = validateFatSlice(entry, source.size, 8 + total);
    if (reason !== null) bad(reason);
    declarations.push(entry);
  }
  const ordered = [...declarations].sort((a, b) => a.offset - b.offset);
  for (let n = 1; n < ordered.length; n++)
    if (ordered[n]!.offset < ordered[n - 1]!.offset + ordered[n - 1]!.size)
      bad("Universal slice declarations overlap.");
  const candidates = declarations.filter(
    (e) =>
      (input.slice_index === undefined || e.index === input.slice_index) &&
      (input.architecture === undefined ||
        architecture(e.cpuType) === input.architecture),
  );
  if (
    (input.slice_index === undefined && input.architecture === undefined) ||
    candidates.length !== 1
  )
    throw new MachoFunctionStartsFailure(
      "Select exactly one original universal slice using architecture or slice_index; repeated CPU families require an index.",
      "selection",
      input.slice_index === undefined ? "architecture" : "slice_index",
    );
  const s = candidates[0]!;
  return {
    offset: s.offset,
    bytes: s.size,
    selected: {
      index: s.index,
      offset: s.offset,
      bytes: s.size,
      cpu_type: s.cpuType,
      cpu_subtype: s.cpuSubtype,
      alignment_exponent: s.alignmentExponent,
    },
  };
}

/** Decode link-edit declarations from a stable random-access source; no disassembly or target execution. */
export async function parseMachoFunctionStarts(
  source: ByteSource,
  artifact: MachoFunctionStarts["artifact"],
  input: InspectMachoFunctionStartsInput,
  signal?: AbortSignal,
): Promise<MachoFunctionStarts> {
  const reader = new Reader(source, input, signal),
    slice = await select(reader);
  const h = await reader.read(slice.offset, Math.min(32, slice.bytes));
  const encoding = thin(h);
  if (!encoding) bad("Selected universal entry has no Mach-O header.");
  const { wide, little } = encoding,
    headerBytes = wide ? 32 : 28,
    bits = wide ? 64 : 32,
    mask = (1n << BigInt(bits)) - 1n;
  if (h.length < headerBytes) bad("Selected Mach-O header is truncated.");
  const cpu = u32(h, 4, little),
    subtype = u32(h, 8, little),
    fileType = u32(h, 12, little),
    ncmds = u32(h, 16, little),
    sizeofcmds = u32(h, 20, little);
  if (
    slice.selected !== null &&
    (slice.selected.cpu_type !== cpu || slice.selected.cpu_subtype !== subtype)
  )
    bad(
      "Universal CPU type/subtype disagrees with the selected Mach-O header.",
    );
  if (
    sizeofcmds > slice.bytes - headerBytes ||
    ncmds > Math.floor(sizeofcmds / 8)
  )
    bad("Mach-O load-command framing is truncated or impossible.");
  reader.budget("max_structure_bytes", sizeofcmds);
  reader.admitMetadata(ncmds);
  const commands = new Window(reader, slice.offset + headerBytes, sizeofcmds),
    segments: Segment[] = [],
    sections: SectionSpan[] = [],
    startsTable = emptyTable(),
    dataTable = emptyTable();
  let at = 0,
    ambiguous = 0;
  for (let n = 0; n < ncmds; n++) {
    if (n % 4096 === 0) await reader.yield();
    const ch = await commands.get(at, 8),
      code = u32(ch, 0, little),
      size = u32(ch, 4, little);
    if (size < 8 || size > sizeofcmds - at || size % (wide ? 8 : 4) !== 0)
      bad("Mach-O command has invalid size or alignment.");
    if (code === 0x26 || code === 0x29) {
      const tally = code === 0x26 ? startsTable : dataTable;
      tally.count++;
      if (size !== 16) tally.misSized++;
      if (size >= 16) {
        const b = await commands.get(at, 16);
        const declaration = {
          offset: u32(b, 8, little),
          size: u32(b, 12, little),
        };
        tally.declarations.push(declaration);
        if (tally.count === 1) tally.first = declaration;
      }
    } else if (code === 1 || code === 0x19) {
      const swide = code === 0x19,
        base = swide ? 72 : 56,
        stride = swide ? 80 : 68;
      if (size < base) bad("Mach-O segment command is truncated.");
      const b = await commands.get(at, base),
        ns = u32(b, swide ? 64 : 48, little);
      if (ns > Math.floor((size - base) / stride))
        bad("Mach-O section declarations extend past their segment command.");
      reader.admitMetadata(1 + ns);
      const segment: Segment = {
        name: name(b, 8),
        address: word(b, 24, swide, little),
        size: word(b, swide ? 32 : 28, swide, little),
        fileOffset: word(b, swide ? 40 : 32, swide, little),
        fileSize: word(b, swide ? 48 : 36, swide, little),
        flags: u32(b, swide ? 68 : 52, little),
        executable: (u32(b, swide ? 60 : 44, little) & 4) !== 0,
      };
      if (segment.address + segment.size > mask + 1n)
        bad("Mach-O segment wraps its address space.");
      if (
        (segment.name === "__TEXT" || segment.name === "__LINKEDIT") &&
        segments.some((s) => s.name === segment.name)
      )
        ambiguous++;
      segments.push(segment);
      for (let s = 0; s < ns; s++) {
        const sb = await commands.get(at + base + s * stride, stride);
        const section = {
          name: name(sb, 0),
          address: word(sb, 32, swide, little),
          size: word(sb, swide ? 40 : 36, swide, little),
        };
        if (section.address + section.size > mask + 1n)
          bad("Mach-O section wraps its address space.");
        sections.push(section);
        if (s % 4096 === 4095) await reader.yield();
      }
    }
    at += size;
  }
  if (at !== sizeofcmds)
    bad("Mach-O load-command sizes do not consume sizeofcmds exactly.");
  const text = segments.find((s) => s.name === "__TEXT"),
    linkedit = segments.find((s) => s.name === "__LINKEDIT");
  const headerBases = new Set(
    segments
      .filter(
        (s) =>
          s.name !== "__PAGEZERO" &&
          s.fileOffset === 0n &&
          s.fileSize >= BigInt(headerBytes) &&
          s.fileSize <= s.size,
      )
      .map((s) => s.address + ((s.flags & 1) !== 0 ? s.size - s.fileSize : 0n)),
  );
  const headerBase =
    fileType === 1 ? 0n : headerBases.size === 1 ? [...headerBases][0]! : null;
  if (headerBases.size > 1) ambiguous++;
  const executable = indexCoveredRanges(
      segments
        .filter((s) => s.executable && s.name !== "__PAGEZERO")
        .map((s) => ({ address: s.address, size: s.size })),
    ),
    mapped = indexCoveredRanges(
      segments
        .filter((s) => s.name !== "__PAGEZERO")
        .map((s) => ({ address: s.address, size: s.size })),
    ),
    sectionIndex = indexSmallestSections(sections);
  const loadTable = (t: Table) => {
    const contained = (f: { offset: number; size: number }) =>
      linkedit !== undefined &&
      BigInt(f.offset) >= linkedit.fileOffset &&
      BigInt(f.offset + f.size) <= linkedit.fileOffset + linkedit.fileSize;
    const outside =
      fileType === 1 ? 0 : t.declarations.filter((f) => !contained(f)).length;
    const truncated = t.declarations.filter(
      (f) => f.offset + f.size > slice.bytes,
    ).length;
    const f = t.first;
    let record: MachoFunctionStarts["function_starts"];
    if (f === null)
      record = {
        status: t.count === 0 ? "absent" : "present",
        dataoff: null,
        datasize: null,
        file_offset: null,
        location: null,
        in_linkedit: null,
      };
    else
      record = {
        status: "present",
        dataoff: f.offset,
        datasize: f.size,
        file_offset:
          BigInt(slice.offset) + BigInt(f.offset) <=
          BigInt(Number.MAX_SAFE_INTEGER)
            ? slice.offset + f.offset
            : null,
        location:
          f.offset > slice.bytes
            ? null
            : {
                offset: slice.offset + f.offset,
                bytes: Math.max(0, Math.min(f.size, slice.bytes - f.offset)),
              },
        in_linkedit: contained(f),
      };
    return { record, outside, truncated };
  };
  const loadedStarts = loadTable(startsTable),
    loadedData = loadTable(dataTable),
    startsRecord = loadedStarts.record,
    dataRecord = loadedData.record;
  const coverage: MachoFunctionStarts["coverage"] = {
    status: "complete",
    total_starts: 0,
    total_data_in_code: 0,
    starts_bytes_examined: 0,
    data_bytes_examined: 0,
    parser_read_bytes: 0,
    ...Object.fromEntries(MACHO_FUNCTION_START_ISSUES.map((k) => [k, 0])),
  } as MachoFunctionStarts["coverage"];
  coverage.duplicate_commands =
    Math.max(0, startsTable.count - 1) + Math.max(0, dataTable.count - 1);
  coverage.mis_sized_commands = startsTable.misSized + dataTable.misSized;
  coverage.outside_linkedit = loadedStarts.outside + loadedData.outside;
  coverage.truncated_commands = loadedStarts.truncated + loadedData.truncated;
  coverage.ambiguous_segments = ambiguous;
  const starts: MachoFunctionStart[] = [],
    data: MachoDataInCode[] = [];
  let outputBytes = 0;
  const keep = (value: MachoFunctionStart | MachoDataInCode) => {
    outputBytes += Buffer.byteLength(JSON.stringify(value)) + 1;
    reader.budget("max_output_bytes", outputBytes);
  };
  const selected = (index: number) =>
    index >= input.offset && index - input.offset < input.limit;
  const dataLength = dataRecord.location?.bytes ?? 0,
    dataCount = Math.floor(dataLength / 8);
  reader.budget("max_entries", dataCount);
  coverage.total_data_in_code = dataCount;
  coverage.data_trailing_bytes = dataLength % 8;
  const dataWindow = new Window(
    reader,
    dataRecord.location?.offset ?? 0,
    dataLength,
  );
  let previousData: number | undefined;
  for (let index = 0; index < dataCount; index++) {
    if (index % 4096 === 0) await reader.yield();
    const b = await dataWindow.get(index * 8, 8),
      offset = u32(b, 0, little),
      length = u16(b, 4, little),
      rawKind = u16(b, 6, little),
      candidate = headerBase === null ? null : headerBase + BigInt(offset),
      address =
        candidate !== null &&
        candidate <= mask &&
        lookupInterval(mapped, candidate) === true
          ? candidate
          : null,
      section =
        address === null
          ? null
          : (lookupInterval(sectionIndex, address) ?? null);
    const issues: MachoDataInCode["issues"] = [];
    if (previousData !== undefined && offset <= previousData) {
      issues.push("out_of_order");
      coverage.unsorted_data++;
    }
    previousData = offset;
    if (length === 0) {
      issues.push("zero_length");
      coverage.zero_length_data++;
    }
    if (address === null) {
      issues.push("unmapped");
      coverage.unmapped_data++;
    }
    if (
      address !== null &&
      length > 0 &&
      (section === null ||
        address + BigInt(length) > section.address + section.size)
    ) {
      issues.push("crosses_section");
      coverage.section_crossings++;
    }
    if (input.kind !== "starts" && selected(index)) {
      const row: MachoDataInCode = {
        index,
        offset,
        vmaddr: address === null ? null : hex(address),
        length,
        raw_kind: rawKind,
        kind: MACHO_DICE_KINDS[rawKind - 1] ?? rawKind,
        section: section?.name ?? null,
        owner: null,
        issues,
        source: { offset: (dataRecord.file_offset ?? 0) + index * 8, bytes: 8 },
      };
      keep(row);
      data.push(row);
    }
  }
  coverage.data_bytes_examined = dataCount * 8;
  const targets = data
    .flatMap((d, slot) =>
      d.vmaddr === null ? [] : [{ address: BigInt(d.vmaddr), slot }],
    )
    .sort((a, b) =>
      a.address < b.address ? -1 : a.address > b.address ? 1 : 0,
    );
  let targetAt = 0,
    best: MachoDataInCode["owner"] = null;
  const startLength = startsRecord.location?.bytes ?? 0,
    startWindow = new Window(
      reader,
      startsRecord.location?.offset ?? 0,
      startLength,
    );
  let cursor = 0,
    previous = text?.address ?? 0n,
    previousCode: bigint | undefined,
    terminated = false,
    stopped = false;
  if (startLength > 0 && text === undefined) coverage.missing_text_anchor = 1;
  if (startLength > 0 && text !== undefined && headerBase !== text.address)
    coverage.text_not_at_header = 1;
  while (cursor < startLength && text !== undefined) {
    if (coverage.total_starts % 4096 === 0) await reader.yield();
    const begin = cursor;
    let delta = 0n,
      done = false;
    for (let n = 0; n < 10; n++) {
      if (cursor === startLength) {
        coverage.uleb_truncated = 1;
        break;
      }
      const byte = await startWindow.byte(cursor++);
      if (n === 9 && (byte & 0xfe) !== 0) {
        coverage.uleb_overflow = 1;
        break;
      }
      delta |= BigInt(byte & 127) << BigInt(n * 7);
      if ((byte & 128) === 0) {
        done = true;
        break;
      }
    }
    if (!done) {
      stopped = true;
      break;
    }
    if (delta === 0n) {
      terminated = true;
      while (cursor < startLength) {
        if (cursor % 4096 === 0) await reader.yield();
        if ((await startWindow.byte(cursor++)) !== 0) {
          coverage.trailing_nonzero = 1;
          break;
        }
      }
      break;
    }
    reader.budget("max_entries", coverage.total_starts + dataCount + 1);
    const sum = previous + delta,
      tagged = sum & mask,
      thumb = cpu === 12 && (tagged & 1n) !== 0n,
      address = thumb ? tagged & ~1n : tagged,
      issues: MachoFunctionStart["issues"] = [];
    if (sum > mask) {
      issues.push("wrapped");
      coverage.non_monotonic++;
    }
    if (previousCode !== undefined && address <= previousCode && sum <= mask) {
      issues.push("non_monotonic");
      coverage.non_monotonic++;
    }
    if (lookupInterval(executable, address) !== true) {
      issues.push("out_of_text");
      coverage.out_of_text++;
    }
    const index = coverage.total_starts++;
    if (issues.length === 0) {
      while (
        targetAt < targets.length &&
        targets[targetAt]!.address < address
      ) {
        data[targets[targetAt]!.slot]!.owner = best;
        targetAt++;
      }
      best = { index, vmaddr: hex(address) };
    }
    if (input.kind !== "data" && selected(index)) {
      const row: MachoFunctionStart = {
        index,
        vmaddr: hex(address),
        ...(cpu === 12 ? { thumb } : {}),
        section: lookupInterval(sectionIndex, address)?.name ?? null,
        encoded: {
          offset: (startsRecord.file_offset ?? 0) + begin,
          bytes: cursor - begin,
          delta: hex(delta),
        },
        issues,
      };
      keep(row);
      starts.push(row);
    }
    if (issues.length > 0) {
      stopped = true;
      break;
    }
    previous = tagged;
    previousCode = address;
  }
  for (; targetAt < targets.length; targetAt++)
    data[targets[targetAt]!.slot]!.owner = best;
  coverage.starts_bytes_examined = cursor;
  if (startLength > 0 && text !== undefined && !terminated && !stopped)
    coverage.unterminated_starts = 1;
  coverage.status = MACHO_FUNCTION_START_ISSUES.some((k) => coverage[k] > 0)
    ? "partial"
    : "complete";
  coverage.parser_read_bytes = reader.used;
  const next = (include: boolean, returned: number, total: number) =>
    include && returned > 0 && input.offset + returned < total
      ? input.offset + returned
      : null;
  const report: MachoFunctionStarts = {
    artifact,
    format: "mach-o",
    architecture: architecture(cpu),
    cpu_type: cpu,
    cpu_subtype: subtype,
    file_type: fileType,
    bits,
    byte_order: little ? "little" : "big",
    selected_slice: slice.selected,
    function_starts: startsRecord,
    data_in_code: dataRecord,
    coverage,
    page: {
      kind: input.kind,
      offset: input.offset,
      limit: input.limit,
      returned_starts: starts.length,
      total_starts: coverage.total_starts,
      next_starts_offset: next(
        input.kind !== "data",
        starts.length,
        coverage.total_starts,
      ),
      returned_data: data.length,
      total_data: dataCount,
      next_data_offset: next(input.kind !== "starts", data.length, dataCount),
    },
    starts,
    data_in_code_entries: data,
    bases: {
      text_vmaddr: text === undefined ? null : hex(text.address),
      mach_header_vmaddr: headerBase === null ? null : hex(headerBase),
    },
    limitations: [
      "Serialized linker declarations only; no disassembly, execution, function extents or runtime ownership is established.",
      "Missing commands do not prove absence of functions or inline data. Partial decoding does not bound the number of unexamined starts.",
      "Starts use the first __TEXT vmaddr as LLVM does; a different or unknown mach_header base makes coverage partial. ARM32 preserves the tagged delta accumulator and clears Thumb bit 0 only for displayed code addresses.",
      "Names are byte-preserving Latin1 projections of fixed-width Mach-O names, not an assertion of original text encoding.",
      "The owner is the greatest valid decoded preceding start, a candidate rather than a proven containing function. Unknown starts or disputed bases can change that interpretation.",
      ...(coverage.duplicate_commands
        ? [
            "Duplicate link-edit commands keep first-declaration selection; later declarations contribute placement/truncation counters.",
          ]
        : []),
      ...(ambiguous
        ? [
            "Repeated named segments or conflicting header mappings remain ambiguous; first named __TEXT/__LINKEDIT selection is not loader emulation.",
          ]
        : []),
    ],
  };
  // Include owner additions and fixed fields in the final serialized-output admission.
  reader.budget("max_output_bytes", Buffer.byteLength(JSON.stringify(report)));
  return report;
}
