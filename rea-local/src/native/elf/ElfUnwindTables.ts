import { createHash } from "node:crypto";
import {
  readElfStructure,
  type ElfStructure,
} from "../../domain/elfStructure.js";
import type {
  ElfUnwindRanges as Report,
  InspectElfUnwindRangesInput as Input,
} from "../../domain/native/elfUnwindRanges.js";

type Span = { offset: number; bytes: number };
type Section = ReturnType<ElfStructure["section"]> & {
  index: number;
  name: Name | null;
};
type Program = ReturnType<ElfStructure["program"]> & { index: number };
type Name = NonNullable<Report["ranges"][number]["symbol"]>["name"];
type View = Span & {
  address: bigint | null;
  bounded: boolean;
  declaration: number | null;
};
type Pointer = NonNullable<Report["eh_frame_hdr"]["eh_frame_pointer"]>;
type Cie = Report["cies"][number] & { hasZ: boolean };
type Fde = Report["ranges"][number];
type RecordRow = Report["records"][number];
type Bases = {
  data: bigint | null;
  dataKind: "got" | "header";
  text: bigint | null;
  fn: bigint | null;
};
const h = (n: bigint | number): string => "0x" + n.toString(16);
const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const formats: Readonly<Record<number, string>> = {
  0: "absptr",
  1: "uleb128",
  2: "udata2",
  3: "udata4",
  4: "udata8",
  9: "sleb128",
  10: "sdata2",
  11: "sdata4",
  12: "sdata8",
};
const applications: Readonly<Record<number, string>> = {
  16: "pcrel",
  32: "textrel",
  48: "datarel",
  64: "funcrel",
  80: "aligned",
};
const encoding = (raw: number) => ({
  raw,
  name:
    raw === 255
      ? "omit"
      : [
          raw & 0x70 ? (applications[raw & 0x70] ?? "unknown-base") : null,
          formats[raw & 15] ?? "unknown-format",
          raw & 0x80 ? "indirect" : null,
        ]
          .filter(Boolean)
          .join("|"),
});
const limits = [
  "This is a serialized .eh_frame declaration inventory with conditional address derivation, not executed stack unwinding, a CFA evaluator, executable validation or complete function discovery.",
  "Only the explicit stable local source is read. No target code, loader, interpreter, indirect pointer, external debug file, filesystem search path or network endpoint is executed or followed.",
  "CIE versions1/3 and the recorded GNU/LSB EH encoding profile are qualified. CFA programs and LSDA contents are preserved by range/hash but not evaluated. .debug_frame, ARM EHABI, SFrame and other unwind formats are not decoded.",
  "Relative bases come from explicit declarations under the recorded selection profile. Missing or conflicting bases and file mappings remain unresolved. The GNU pointer profile preserves raw zero and wraps resolved addresses at the ELF width.",
  "FDE ranges can overlap, split functions or describe discarded/indirect entries. Their absence does not prove that no code/function exists. Header agreement concerns decoded declarations, not runtime unwinder behavior.",
  "Section/symbol/augmentation text is a reversible Latin1 projection of untrusted original bytes; its original encoding is unknown. Symbol annotations are exact-start candidates, with FUNC preferred to IFUNC resolver then NOTYPE and .symtab breaking ties.",
  "Only the first distinct named frame/header declaration is decoded; all selected/ignored declaration sources are retained. Matching aliases do not require a second decode; distinct duplicates make coverage partial.",
  "All records are examined before paging. Returned CIEs are exactly those referenced by this page; totals and raw record provenance describe the whole admitted frame scan. Raising a parser budget does not raise transport capacity.",
];

/** An expected framing, admission, profile or cancellation refusal. */
export class ElfUnwindParseError extends Error {
  constructor(
    readonly kind: "malformed" | "unsupported" | "limit" | "cancelled",
    message: string,
    readonly limit?: string,
    readonly maximum?: number,
    readonly required?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ElfUnwindParseError";
  }
}
class RecordProblem extends Error {}

class State {
  used = 0;
  readonly sections: Section[] = [];
  readonly programs: Program[] = [];
  readonly loads: Program[] = [];
  readonly cies: Cie[] = [];
  readonly ranges: Fde[] = [];
  readonly cieAt = new Map<number, Cie>();
  readonly report: Report;
  constructor(
    readonly bytes: Buffer,
    readonly elf: ElfStructure,
    readonly input: Input,
    artifact: Report["artifact"],
    readonly signal?: AbortSignal,
  ) {
    this.mem(8192 + artifact.path.length * 16);
    const base = (): Report["bases"]["got"] => ({
      status: "absent",
      address_hex: null,
      candidates: [],
    });
    this.report = {
      artifact,
      format: elf.bits === 32 ? "elf32" : "elf64",
      byte_order: elf.little ? "little" : "big",
      machine: elf.machine,
      type: elf.type,
      section_names: elf.sectionCount === 0 ? "unavailable" : "complete",
      declarations: [],
      bases: { text: base(), got: base() },
      eh_frame: {
        status: "unknown",
        source: null,
        source_ids: [],
        address_hex: null,
        location: null,
        extent: null,
        terminated: null,
        examined_bytes: 0,
        stop_reason: null,
      },
      eh_frame_hdr: {
        status: "unknown",
        source_ids: [],
        location: null,
        version: null,
        eh_frame_pointer: null,
        fde_count: null,
        table_encoding: null,
        declared_fde_count: null,
        table_complete: false,
        search_order: "unavailable",
        rows: [],
        agreement: "unavailable",
      },
      debug_frame: { status: "unknown", source_ids: [], location: null },
      records: [],
      cies: [],
      ranges: [],
      page: {
        offset: input.offset,
        limit: input.limit,
        returned: 0,
        total: 0,
        next_offset: null,
      },
      coverage: {
        profile: "gnu-lsb-eh-frame",
        status: "complete",
        total_cies: 0,
        total_ranges: 0,
        examined_records: 0,
        examined_cie_records: 0,
        examined_fde_records: 0,
        examined_symbols: 0,
        examined_dynamic_entries: 0,
        examined_header_entries: 0,
        ranges_with_symbols: 0,
        ranges_without_symbols: 0,
        zero_initial_fdes: 0,
        indirect_initial_fdes: 0,
      },
      issues: [],
      limitations: [...limits],
    };
  }
  active(): void {
    if (this.signal?.aborted)
      throw new ElfUnwindParseError(
        "cancelled",
        "ELF unwind inspection cancelled.",
        undefined,
        undefined,
        undefined,
        { cause: this.signal.reason },
      );
  }
  admit(key: keyof Input, n: number): void {
    this.active();
    const max = this.input[key];
    if (typeof max !== "number" || !Number.isSafeInteger(n) || n > max)
      throw new ElfUnwindParseError(
        "limit",
        `ELF unwind work exceeds ${key}.`,
        key,
        typeof max === "number" ? max : 0,
        n,
      );
  }
  mem(n: number): void {
    const required = this.used + n;
    this.admit("max_decoded_bytes", required);
    this.used = required;
  }
  issue(
    code: string,
    facet: Report["issues"][number]["facet"],
    message: string,
    location: Span | null = null,
  ): void {
    this.mem(384 + message.length * 8);
    this.report.issues.push({ code, facet, message, location });
  }
  check(at: number, n: number, end = this.bytes.length): Span {
    if (
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(n) ||
      at < 0 ||
      n < 0 ||
      at > Math.min(end, this.bytes.length) - n
    )
      throw new RecordProblem(
        "The requested record bytes leave the admitted source window.",
      );
    return { offset: at, bytes: n };
  }
  u(at: number, n: 1 | 2 | 4 | 8, end = this.bytes.length): bigint {
    this.check(at, n, end);
    if (n === 1) return BigInt(this.bytes[at]!);
    if (n === 8)
      return this.elf.little
        ? this.bytes.readBigUInt64LE(at)
        : this.bytes.readBigUInt64BE(at);
    return BigInt(
      n === 2
        ? this.elf.little
          ? this.bytes.readUInt16LE(at)
          : this.bytes.readUInt16BE(at)
        : this.elf.little
          ? this.bytes.readUInt32LE(at)
          : this.bytes.readUInt32BE(at),
    );
  }
  leb(
    at: number,
    end: number,
    signed: boolean,
  ): { value: bigint; next: number } {
    let value = 0n,
      shift = 0n;
    for (let i = 0; i < 10; i++) {
      const byte = Number(this.u(at + i, 1, end));
      value |= BigInt(byte & 127) << shift;
      shift += 7n;
      if (!(byte & 128)) {
        if (signed && byte & 64) value -= 1n << shift;
        if (
          value < (signed ? -(1n << 63n) : 0n) ||
          value > (signed ? (1n << 63n) - 1n : (1n << 64n) - 1n)
        )
          throw new RecordProblem(
            "A LEB128 operand exceeds its qualified 64-bit integer representation.",
          );
        return { value, next: at + i + 1 };
      }
    }
    throw new RecordProblem(
      "A LEB128 operand exceeds ten bytes or is unterminated.",
    );
  }
  block(at: number, n: number): { location: Span; sha256: string } {
    const location = this.check(at, n);
    this.mem(256);
    return { location, sha256: digest(this.bytes.subarray(at, at + n)) };
  }
  text(at: number, n: number): Name {
    this.check(at, n + 1);
    this.mem(256 + n * 10);
    const bytes = this.bytes.subarray(at, at + n);
    return {
      text: bytes.toString("latin1"),
      bytes_hex: bytes.toString("hex"),
      encoding: "latin1",
      location: { offset: at, bytes: n + 1 },
    };
  }
  encoded(at: number, n: number): boolean {
    return this.sections.some(
      (sec) =>
        sec.type !== 8 &&
        (sec.flags & 0x800n) !== 0n &&
        BigInt(at) < sec.offset + sec.size &&
        sec.offset < BigInt(at + n),
    );
  }
  /** All PT_LOAD mappings must agree, including overlapping zero-filled memory. */
  map(address: bigint, n: number): number | null {
    const count = BigInt(n);
    let found: bigint | null = null;
    for (const load of this.loads)
      if (
        address >= load.virtualAddress &&
        address - load.virtualAddress <= load.size - count
      ) {
        const at = load.offset + address - load.virtualAddress;
        if (found !== null && found !== at)
          throw new RecordProblem(
            "Conflicting PT_LOAD declarations map this address to different bytes.",
          );
        found = at;
      }
    if (found !== null) {
      for (const p of this.loads) {
        const lo = address > p.virtualAddress ? address : p.virtualAddress,
          hi =
            address + count < p.virtualAddress + p.memorySize
              ? address + count
              : p.virtualAddress + p.memorySize;
        if (
          lo < hi &&
          (hi > p.virtualAddress + p.size ||
            p.offset + lo - p.virtualAddress !== found + lo - address)
        )
          throw new RecordProblem(
            "PT_LOAD overlaps disagree on file backing or zero-filled memory.",
          );
      }
      if (found > BigInt(this.bytes.length) - count)
        throw new RecordProblem("The mapped range is outside the file.");
      return Number(found);
    }
    if (
      this.loads.some(
        (p) =>
          address < p.virtualAddress + p.memorySize &&
          p.virtualAddress < address + count,
      )
    )
      throw new RecordProblem(
        "PT_LOAD memory overlaps this range without complete file backing.",
      );
    // Section-only translation is a declaration-based fallback, never an ambient memory read.
    for (const sec of this.sections)
      if (
        (sec.flags & 2n) !== 0n &&
        sec.type !== 8 &&
        (sec.flags & 0x800n) === 0n &&
        address >= sec.address &&
        address - sec.address <= sec.size - count
      ) {
        const at = sec.offset + address - sec.address;
        if (at > BigInt(this.bytes.length) - count) continue;
        if (found !== null && found !== at)
          throw new RecordProblem(
            "SHF_ALLOC declarations map this address to conflicting file bytes.",
          );
        found = at;
      }
    return found === null ? null : Number(found);
  }
  va(at: number, n: number, view?: View): bigint | null {
    let found: bigint | null = null;
    for (const load of this.loads)
      if (
        BigInt(at) >= load.offset &&
        BigInt(at + n) <= load.offset + load.size
      ) {
        const address = load.virtualAddress + BigInt(at) - load.offset;
        if (found !== null && found !== address)
          throw new RecordProblem(
            "File bytes have conflicting PT_LOAD virtual addresses.",
          );
        found = address;
      }
    const declared =
      view?.address === null || view === undefined
        ? null
        : view.address + BigInt(at - view.offset);
    if (found !== null && declared !== null && found !== declared)
      throw new RecordProblem(
        "The selected section/program address disagrees with PT_LOAD mapping.",
      );
    if (found !== null) {
      const mapped = this.map(found, n);
      if (mapped !== at)
        throw new RecordProblem(
          "The virtual range does not map back to the selected bytes.",
        );
      return found;
    }
    return declared;
  }
  span(sec: Section): Span | null {
    if (sec.type === 8 || sec.offset > BigInt(this.bytes.length)) return null;
    const n =
      sec.size > BigInt(this.bytes.length) - sec.offset
        ? BigInt(this.bytes.length) - sec.offset
        : sec.size;
    return { offset: Number(sec.offset), bytes: Number(n) };
  }
  names(name: string): Section[] {
    return this.sections.filter((sec) => sec.name?.text === name);
  }
  pointer(
    at: number,
    end: number,
    raw: number,
    view: View,
    bases: Bases,
    scalar = false,
  ): { value: bigint | null; next: number; pointer: Pointer } {
    const out: Pointer = {
      encoding: encoding(raw),
      location: null,
      stored_hex: "",
      raw_value_decimal: null,
      address_hex: null,
      status: raw === 255 ? "omitted" : "unresolved",
      base: null,
      base_address_hex: null,
      wrapped: false,
      reason: null,
    };
    if (raw === 255) return { value: null, next: at, pointer: out };
    const format = raw & 15,
      app = raw & 0x70;
    let cursor = at;
    if (app === 0x50) {
      if (raw !== 0x50)
        throw new RecordProblem("Only literal DW_EH_PE_aligned is qualified.");
      const va = this.va(at, 0, view);
      if (va === null)
        throw new RecordProblem(
          "Aligned EH decoding needs a declared virtual address.",
        );
      cursor += Number(-va & BigInt(this.elf.bits / 8 - 1));
    }
    let value: bigint, next: number;
    if (format === 1 || format === 9) {
      const v = this.leb(cursor, end, format === 9);
      value = v.value;
      next = v.next;
    } else {
      const widths: Readonly<Record<number, 1 | 2 | 4 | 8>> = {
          0: this.elf.bits === 64 ? 8 : 4,
          2: 2,
          3: 4,
          4: 8,
          10: 2,
          11: 4,
          12: 8,
        },
        width = widths[format];
      if (width === undefined)
        throw new RecordProblem(
          "The EH pointer value encoding is not qualified.",
        );
      value = this.u(cursor, width, end);
      if (format >= 10) value = BigInt.asIntN(width * 8, value);
      next = cursor + width;
    }
    if (this.encoded(cursor, next - cursor))
      throw new RecordProblem(
        "Encoded SHF_COMPRESSED bytes cannot supply a plain EH field.",
      );
    const location = this.check(cursor, next - cursor, end);
    this.mem(512 + location.bytes * 8);
    out.location = location;
    out.stored_hex = this.bytes.subarray(cursor, next).toString("hex");
    out.raw_value_decimal = value.toString();
    if (scalar) {
      out.address_hex = value >= 0n ? h(value) : null;
      out.status = "resolved";
      out.base = "absolute";
      return { value, next, pointer: out };
    }
    if (BigInt.asUintN(this.elf.bits, value) === 0n) {
      out.base =
        app === 0
          ? "absolute"
          : app === 0x10
            ? "pc"
            : app === 0x20
              ? "text"
              : app === 0x30
                ? bases.dataKind
                : app === 0x40
                  ? "function"
                  : app === 0x50
                    ? "aligned"
                    : null;
      if (out.base === null)
        throw new RecordProblem(
          "The EH pointer relative-base encoding is not qualified.",
        );
      out.address_hex = "0x0";
      out.status = "resolved";
      out.wrapped = value !== 0n;
      if (value !== 0n)
        out.reason =
          "The stored operand becomes null after native pointer-width conversion.";
      return { value: 0n, next, pointer: out };
    }
    let base: bigint | null = 0n;
    if (app === 0) out.base = "absolute";
    else if (app === 0x10) {
      out.base = "pc";
      base = this.va(cursor, next - cursor, view);
    } else if (app === 0x20) {
      out.base = "text";
      base = bases.text;
    } else if (app === 0x30) {
      out.base = bases.dataKind;
      base = bases.data;
    } else if (app === 0x40) {
      out.base = "function";
      base = bases.fn;
    } else if (app === 0x50) out.base = "aligned";
    else
      throw new RecordProblem(
        "The EH pointer relative-base encoding is not qualified.",
      );
    out.base_address_hex = base === null ? null : h(base);
    if (base === null) {
      out.reason =
        "The declared relative base or file-to-virtual mapping is unavailable.";
      return { value: null, next, pointer: out };
    }
    const sum = value + base,
      address = BigInt.asUintN(this.elf.bits, sum);
    out.address_hex = h(address);
    out.wrapped = address !== sum;
    out.status = raw & 128 ? "indirect" : "resolved";
    return { value: address, next, pointer: out };
  }
  record(at: number, n: number): RecordRow {
    this.admit("max_records", this.report.records.length + 1);
    this.mem(768);
    const row: RecordRow = {
      index: this.report.records.length,
      kind: "unknown",
      location: this.check(at, n),
      sha256: digest(this.bytes.subarray(at, at + n)),
      length_format: "unavailable",
      length_hex: null,
      cie_pointer_hex: null,
      cie_offset: null,
      status: "unavailable",
      reason: null,
    };
    this.report.records.push(row);
    return row;
  }
}

function* directory(s: State): Generator<void, void, void> {
  let names: Span | null = null;
  if (s.elf.sectionCount && s.elf.sectionNameIndex !== 0) {
    const t = s.elf.section(s.elf.sectionNameIndex);
    if (t.type === 3 && (t.flags & 0x800n) === 0n) {
      try {
        names = s.elf.range(t.offset, t.size, "ELF section names");
        if (
          !names.bytes ||
          s.bytes[names.offset] !== 0 ||
          s.bytes[names.offset + names.bytes - 1] !== 0
        ) {
          s.report.section_names = "partial";
          s.issue(
            "section_names_boundary",
            "directory",
            "Section-name boundary NUL bytes are missing; complete name selection is unqualified.",
            names,
          );
        }
      } catch {
        s.report.section_names = "unavailable";
      }
    } else s.report.section_names = "unavailable";
  } else s.report.section_names = "unavailable";
  if (s.elf.sectionCount && names === null)
    s.issue(
      "section_names_unavailable",
      "directory",
      "Section names are unavailable; named-section absence is unknown.",
    );
  const cache = new Map<number, Name | null>();
  for (let index = 0; index < s.elf.sectionCount; index++) {
    const sec = s.elf.section(index);
    s.mem(512);
    let name: Name | null = null;
    if (names !== null) {
      const prior = cache.get(sec.nameOffset);
      if (prior !== undefined) name = prior;
      else {
        const at = names.offset + sec.nameOffset,
          end = names.offset + names.bytes,
          zero =
            sec.nameOffset < names.bytes
              ? s.bytes.subarray(at, end).indexOf(0)
              : -1;
        if (zero < 0) {
          s.report.section_names = "partial";
          s.issue(
            "section_name_unreadable",
            "directory",
            `Section ${index} has no admitted terminated name.`,
          );
        } else name = s.text(at, zero);
        cache.set(sec.nameOffset, name);
      }
    }
    s.sections.push({ ...sec, index, name });
    if ((index & 255) === 0) {
      s.active();
      yield;
    }
  }
  for (let index = 0; index < s.elf.programCount; index++) {
    const p = { ...s.elf.program(index), index };
    s.mem(256);
    s.programs.push(p);
    if (p.type === 1) {
      if (
        p.size > p.memorySize ||
        p.virtualAddress + p.memorySize > 1n << BigInt(s.elf.bits) ||
        p.offset + p.size > BigInt(s.bytes.length)
      )
        s.issue(
          "invalid_load",
          "mapping",
          `PT_LOAD ${index} is not admitted for virtual mapping.`,
        );
      else s.loads.push(p);
    }
    if ((index & 255) === 0) {
      s.active();
      yield;
    }
  }
  const kinds: Readonly<
    Record<string, Report["declarations"][number]["kind"]>
  > = {
    ".eh_frame": "eh_frame",
    ".eh_frame_hdr": "eh_frame_hdr",
    ".debug_frame": "debug_frame",
    ".ARM.exidx": "arm_exidx",
    ".sframe": "sframe",
  };
  for (const sec of s.sections) {
    const kind = sec.name === null ? undefined : kinds[sec.name.text];
    if (kind === undefined) continue;
    const loc = s.span(sec);
    s.mem(512);
    s.report.declarations.push({
      id: s.report.declarations.length,
      kind,
      source: "section",
      source_index: sec.index,
      address_hex: h(sec.address),
      offset_hex: h(sec.offset),
      bytes_hex: h(sec.size),
      flags_hex: h(sec.flags),
      location: loc,
      encoded: (sec.flags & 0x800n) !== 0n,
      nobits: sec.type === 8,
      reason:
        sec.type === 8
          ? "nobits"
          : loc === null
            ? "outside-file"
            : BigInt(loc.bytes) !== sec.size
              ? "partial-file-backing"
              : null,
    });
  }
  for (const p of s.programs)
    if (p.type === 0x6474e550) {
      s.mem(512);
      const inFile =
        p.offset <= BigInt(s.bytes.length) &&
        p.size <= BigInt(s.bytes.length) - p.offset;
      s.report.declarations.push({
        id: s.report.declarations.length,
        kind: "eh_frame_hdr",
        source: "program",
        source_index: p.index,
        address_hex: h(p.virtualAddress),
        offset_hex: h(p.offset),
        bytes_hex: h(p.size),
        flags_hex: h(p.flags),
        location: inFile
          ? { offset: Number(p.offset), bytes: Number(p.size) }
          : null,
        encoded: false,
        nobits: false,
        reason: inFile ? null : "outside-file",
      });
    }
}
function select(
  s: State,
  kind: Report["declarations"][number]["kind"],
): { view: View | null; ids: number[]; status: Report["eh_frame"]["status"] } {
  const candidates = s.report.declarations.filter((d) => d.kind === kind),
    sections = candidates.filter((d) => d.source === "section"),
    chosen = (sections.length ? sections : candidates)[0];
  if (chosen === undefined)
    return {
      view: null,
      ids: [],
      status: s.report.section_names === "complete" ? "absent" : "unknown",
    };
  const selected = sections.length ? sections : candidates,
    hasAddressAuthority = (d: typeof chosen) =>
      d.source === "program" || (BigInt(d.flags_hex) & 2n) !== 0n,
    identical = (d: typeof chosen) =>
      d.offset_hex === chosen.offset_hex &&
      d.bytes_hex === chosen.bytes_hex &&
      (!hasAddressAuthority(d) ||
        !hasAddressAuthority(chosen) ||
        d.address_hex === chosen.address_hex) &&
      d.encoded === chosen.encoded &&
      d.nobits === chosen.nobits;
  if (selected.some((d) => !identical(d)))
    s.issue(
      "distinct_duplicate_declaration",
      kind === "eh_frame_hdr" ? "header" : "frame",
      `Multiple distinct ${kind} declarations exist; only the first is decoded.`,
      chosen.location,
    );
  if (
    sections.length &&
    candidates.some((d) => d.source === "program" && !identical(d))
  )
    s.issue(
      "header_section_segment_conflict",
      "header",
      "The named header and PT_GNU_EH_FRAME disagree on address, bytes or storage interpretation; the section is selected.",
      chosen.location,
    );
  const ids = candidates.filter(identical).map((d) => d.id);
  if (chosen.location === null || chosen.nobits || chosen.encoded) {
    s.issue(
      "table_not_decodable",
      kind === "eh_frame_hdr" ? "header" : "frame",
      `${kind} is encoded, NOBITS or outside the file.`,
      chosen.location,
    );
    return { view: null, ids, status: "incomplete" };
  }
  if (chosen.reason !== null)
    s.issue(
      "table_partial_backing",
      kind === "eh_frame_hdr" ? "header" : "frame",
      `${kind} is only partially backed by source bytes.`,
      chosen.location,
    );
  const view: View = {
    ...chosen.location,
    address:
      chosen.source === "section" && (BigInt(chosen.flags_hex) & 2n) === 0n
        ? null
        : BigInt(chosen.address_hex),
    bounded: true,
    declaration: chosen.id,
  };
  // Non-ALLOC sh_addr is not address authority. Resolve the common view once
  // from admitted PT_LOAD bytes so header datarel and frame identity agree.
  if (view.address === null && kind !== "debug_frame") {
    try {
      view.address = s.va(view.offset, Math.min(1, view.bytes), view);
    } catch (cause) {
      if (!(cause instanceof RecordProblem)) throw cause;
      s.issue(
        "table_virtual_mapping_unknown",
        "mapping",
        cause.message,
        chosen.location,
      );
    }
  }
  return {
    view,
    ids,
    status: chosen.reason === null ? "present" : "incomplete",
  };
}
const selectBase = (
  s: State,
  kind: "text" | "got",
  candidates: Report["bases"]["got"]["candidates"],
  priority: readonly string[],
) => {
  const row = s.report.bases[kind];
  row.candidates = candidates;
  for (const prefix of priority) {
    const selected = candidates.filter((c) => c.source.startsWith(prefix));
    if (!selected.length) continue;
    const values = new Set(selected.map((c) => c.address_hex));
    row.status = values.size === 1 ? "selected" : "ambiguous";
    row.address_hex = values.size === 1 ? selected[0]!.address_hex : null;
    if (values.size > 1)
      s.issue(
        "relative_base_conflict",
        "bases",
        `Multiple ${kind} base declarations in the selected priority group disagree.`,
      );
    return;
  }
};
function* bases(s: State): Generator<void, void, void> {
  const texts: Report["bases"]["text"]["candidates"] = [],
    gots: Report["bases"]["got"]["candidates"] = [];
  for (const p of s.loads)
    if (p.flags & 1) {
      s.mem(256);
      texts.push({
        address_hex: h(p.virtualAddress),
        source: `PT_LOAD-executable:${p.index}`,
        location: { offset: Number(p.offset), bytes: Number(p.size) },
      });
    }
  for (const sec of s.sections) {
    if ((sec.flags & 2n) === 0n) continue;
    const name = sec.name?.text;
    if (name !== ".text" && name !== ".got.plt" && name !== ".got") continue;
    s.mem(256);
    if (name === ".text")
      texts.push({
        address_hex: h(sec.address),
        source: `section:.text:${sec.index}`,
        location: s.span(sec),
      });
    else if ((sec.flags & 0x800n) === 0n)
      gots.push({
        address_hex: h(sec.address),
        source: `section:${name}:${sec.index}`,
        location: s.span(sec),
      });
  }
  const seen = new Set<string>();
  for (const p of s.programs) {
    if (p.type !== 2) continue;
    const key = p.offset + ":" + p.size;
    if (seen.has(key)) continue;
    seen.add(key);
    s.mem(256);
    if (
      p.offset > BigInt(s.bytes.length) ||
      p.size > BigInt(s.bytes.length) - p.offset
    ) {
      s.issue(
        "dynamic_outside_file",
        "bases",
        "PT_DYNAMIC cannot supply an admitted GOT declaration.",
      );
      continue;
    }
    const stride = s.elf.bits / 4,
      start = Number(p.offset),
      end = start + Number(p.size);
    let terminated = false;
    if (s.encoded(start, Number(p.size))) {
      s.issue(
        "dynamic_encoded",
        "bases",
        "Encoded dynamic bytes cannot supply DT_PLTGOT.",
        { offset: start, bytes: Number(p.size) },
      );
      continue;
    }
    for (let at = start; at + stride <= end; at += stride) {
      s.admit(
        "max_dynamic_entries",
        s.report.coverage.examined_dynamic_entries + 1,
      );
      s.report.coverage.examined_dynamic_entries++;
      const tag = s.u(at, s.elf.bits === 64 ? 8 : 4, end),
        value = s.u(at + stride / 2, s.elf.bits === 64 ? 8 : 4, end);
      if (tag === 0n) {
        terminated = true;
        break;
      }
      if (tag === 3n) {
        s.mem(256);
        gots.push({
          address_hex: h(value),
          source: `DT_PLTGOT:${p.index}`,
          location: { offset: at, bytes: stride },
        });
      }
      if ((s.report.coverage.examined_dynamic_entries & 255) === 0) {
        s.active();
        yield;
      }
    }
    if (!terminated)
      s.issue(
        "dynamic_unterminated",
        "bases",
        "PT_DYNAMIC has no admitted complete DT_NULL; its observed GOT declarations remain qualified.",
        { offset: start, bytes: end - start },
      );
  }
  selectBase(s, "text", texts, ["PT_LOAD-executable:", "section:.text:"]);
  selectBase(s, "got", gots, [
    "DT_PLTGOT:",
    "section:.got.plt:",
    "section:.got:",
  ]);
}
const frameBases = (s: State): Bases => ({
  data:
    s.report.bases.got.address_hex === null
      ? null
      : BigInt(s.report.bases.got.address_hex),
  dataKind: "got",
  text:
    s.report.bases.text.address_hex === null
      ? null
      : BigInt(s.report.bases.text.address_hex),
  fn: null,
});
function* header(
  s: State,
  selection: ReturnType<typeof select>,
): Generator<void, void, void> {
  const r = s.report.eh_frame_hdr,
    v = selection.view;
  r.status = selection.status;
  r.source_ids = selection.ids;
  r.location = v === null ? null : { offset: v.offset, bytes: v.bytes };
  if (v === null) return;
  const end = v.offset + v.bytes;
  let cursor = v.offset;
  const b: Bases = { ...frameBases(s), data: v.address, dataKind: "header" };
  try {
    if (s.encoded(cursor, v.bytes))
      throw new RecordProblem("The header aliases encoded section bytes.");
    r.version = Number(s.u(cursor, 1, end));
    const ptr = Number(s.u(cursor + 1, 1, end)),
      count = Number(s.u(cursor + 2, 1, end)),
      table = Number(s.u(cursor + 3, 1, end));
    r.table_encoding = encoding(table);
    cursor += 4;
    if (r.version !== 1)
      throw new RecordProblem("Only .eh_frame_hdr version1 is qualified.");
    const ep = s.pointer(cursor, end, ptr, v, b);
    r.eh_frame_pointer = ep.pointer;
    cursor = ep.next;
    if (ep.pointer.status !== "resolved" && ep.pointer.status !== "omitted") {
      s.issue(
        "header_frame_pointer_unknown",
        "header",
        "The header's frame pointer is indirect or unresolved; it is not followed.",
        ep.pointer.location,
      );
      r.status = "incomplete";
    }
    const cp = s.pointer(cursor, end, count, v, b);
    r.fde_count = cp.pointer;
    cursor = cp.next;
    if (cp.pointer.status === "resolved" && cp.value !== null && cp.value >= 0n)
      r.declared_fde_count = cp.value.toString();
    if (cp.pointer.status === "omitted" || table === 255) return;
    if (
      cp.pointer.status !== "resolved" ||
      cp.value === null ||
      cp.value < 0n
    ) {
      r.status = "incomplete";
      s.issue(
        "header_count_unknown",
        "header",
        "The encoded header count is indirect, negative or unresolved; no search table is selected.",
        cp.pointer.location,
      );
      return;
    }
    r.declared_fde_count = cp.value.toString();
    let previous: bigint | null = null;
    let sorted = true;
    for (let index = 0; BigInt(index) < cp.value; index++) {
      if (cursor >= end) {
        r.status = "incomplete";
        s.issue(
          "header_table_short",
          "header",
          "The search table ends before its declared count.",
          r.location,
        );
        break;
      }
      s.admit("max_header_entries", r.rows.length + 1);
      s.mem(512);
      const at = cursor,
        a = s.pointer(cursor, end, table, v, b);
      cursor = a.next;
      const f = s.pointer(cursor, end, table, v, b);
      cursor = f.next;
      let mapped: number | null = null;
      if (f.pointer.status === "resolved" && f.value !== null) {
        try {
          mapped = s.map(f.value, 1);
        } catch (cause) {
          if (!(cause instanceof RecordProblem)) throw cause;
          s.issue(
            "header_fde_mapping_unknown",
            "mapping",
            cause.message,
            f.pointer.location,
          );
        }
      }
      r.rows.push({
        index,
        location: { offset: at, bytes: cursor - at },
        initial_location: a.pointer,
        fde_address: f.pointer,
        fde_offset: mapped,
      });
      s.report.coverage.examined_header_entries++;
      if (
        a.pointer.status !== "resolved" ||
        f.pointer.status !== "resolved" ||
        a.value === null ||
        f.value === null
      ) {
        r.status = "incomplete";
        s.issue(
          "header_row_indirect",
          "header",
          "An encoded search row is indirect or unresolved; pointer slots do not establish starts or FDE identity.",
          { offset: at, bytes: cursor - at },
        );
      } else {
        if (previous !== null && a.value < previous) sorted = false;
        previous = a.value;
      }
      s.active();
      yield;
    }
    r.table_complete =
      BigInt(r.rows.length) === cp.value && r.status === "present";
    if (r.table_complete) {
      r.search_order = sorted ? "sorted" : "unsorted";
      if (!sorted)
        s.issue(
          "header_search_unsorted",
          "header",
          "The search table is not in increasing initial-location order; binary-search agreement is unqualified.",
          r.location,
        );
    }
  } catch (cause) {
    if (!(cause instanceof RecordProblem)) throw cause;
    r.status = "incomplete";
    s.issue("header_malformed", "header", cause.message, {
      offset: Math.min(cursor, end),
      bytes: 0,
    });
  }
}

function decodeCie(
  s: State,
  view: View,
  row: RecordRow,
  body: number,
  end: number,
): Cie {
  let cursor = body;
  const version = Number(s.u(cursor++, 1, end));
  if (version !== 1 && version !== 3)
    throw new RecordProblem(
      `CIE version ${version} is outside the qualified versions1/3 profile.`,
    );
  const zero = s.bytes.subarray(cursor, end).indexOf(0);
  if (zero < 0)
    throw new RecordProblem(
      "The CIE augmentation is not NUL-terminated inside its record.",
    );
  const augmentation = s.text(cursor, zero);
  cursor += zero + 1;
  if (!/^(?:z[PLRSB]*|[PLRSB]*)$/u.test(augmentation.text))
    throw new RecordProblem(
      "The CIE has an unknown augmentation letter; subsequent fields/encodings are not qualified.",
    );
  const code = s.leb(cursor, end, false),
    data = s.leb(code.next, end, true);
  cursor = data.next;
  let register: bigint;
  if (version === 1) register = s.u(cursor++, 1, end);
  else {
    const r = s.leb(cursor, end, false);
    register = r.value;
    cursor = r.next;
  }
  const hasZ = augmentation.text.startsWith("z");
  let augEnd = end;
  if (hasZ) {
    const size = s.leb(cursor, end, false);
    if (size.value > BigInt(end - size.next))
      throw new RecordProblem(
        "The CIE augmentation length exceeds its record.",
      );
    cursor = size.next;
    augEnd = cursor + Number(size.value);
  }
  let pointer = encoding(0),
    lsda: ReturnType<typeof encoding> | null = null,
    personality: Pointer | null = null,
    signal = false,
    bKey = false;
  for (const letter of hasZ ? augmentation.text.slice(1) : augmentation.text) {
    if (letter === "P") {
      const raw = Number(s.u(cursor++, 1, augEnd)),
        value = s.pointer(cursor, augEnd, raw, view, frameBases(s));
      personality = value.pointer;
      cursor = value.next;
      if (personality.status === "unresolved")
        s.issue(
          "personality_unresolved",
          "frame",
          "A CIE personality retains raw fields but its relative base/address is unavailable.",
          personality.location,
        );
    } else if (letter === "L")
      lsda = encoding(Number(s.u(cursor++, 1, augEnd)));
    else if (letter === "R")
      pointer = encoding(Number(s.u(cursor++, 1, augEnd)));
    else if (letter === "S") signal = true;
    else if (letter === "B") bKey = true;
  }
  if (hasZ) cursor = augEnd;
  const cie: Cie = {
    index: s.cies.length,
    record_index: row.index,
    location: row.location,
    version,
    augmentation,
    code_alignment: code.value.toString(),
    data_alignment: data.value.toString(),
    return_address_register: register.toString(),
    pointer_encoding: pointer,
    lsda_encoding: lsda,
    personality,
    signal_frame: signal,
    b_key: bKey,
    instructions: s.block(cursor, end - cursor),
    hasZ,
  };
  s.mem(1024);
  s.cies.push(cie);
  s.cieAt.set(row.location.offset, cie);
  return cie;
}
function decodeFde(
  s: State,
  view: View,
  row: RecordRow,
  body: number,
  end: number,
  cie: Cie,
): void {
  const start = s.pointer(
    body,
    end,
    cie.pointer_encoding.raw,
    view,
    frameBases(s),
  );
  if (
    start.pointer.status === "unresolved" ||
    start.pointer.status === "omitted" ||
    start.value === null
  )
    throw new RecordProblem(
      "The FDE initial location is omitted or unresolved.",
    );
  if (start.value === 0n) {
    row.status = "discarded";
    row.reason =
      "Zero initial location after native pointer-width conversion is skipped under the GNU discarded/unrelocated-entry profile.";
    s.report.coverage.zero_initial_fdes++;
    return;
  }
  if (start.pointer.status === "indirect") {
    row.status = "indirect";
    row.reason =
      "An indirect initial location names a pointer slot; no function start is established.";
    s.report.coverage.indirect_initial_fdes++;
    s.issue("fde_start_indirect", "frame", row.reason, start.pointer.location);
    return;
  }
  const length = s.pointer(
    start.next,
    end,
    cie.pointer_encoding.raw & 15,
    view,
    frameBases(s),
    true,
  );
  if (length.value === null || length.value < 0n)
    throw new RecordProblem("The FDE range length is unavailable or negative.");
  let cursor = length.next,
    lsda: Pointer | null = null;
  if (cie.hasZ) {
    const size = s.leb(cursor, end, false);
    if (size.value > BigInt(end - size.next))
      throw new RecordProblem(
        "The FDE augmentation length exceeds its record.",
      );
    const limit = size.next + Number(size.value);
    cursor = size.next;
    if (cie.lsda_encoding !== null && cie.lsda_encoding.raw !== 255) {
      const value = s.pointer(cursor, limit, cie.lsda_encoding.raw, view, {
        ...frameBases(s),
        fn: start.value,
      });
      lsda = value.pointer;
      if (lsda.status === "unresolved")
        s.issue(
          "lsda_unresolved",
          "frame",
          "The LSDA declaration retains raw fields but its relative base/address is unavailable.",
          lsda.location,
        );
    }
    cursor = limit;
  }
  s.admit("max_ranges", s.ranges.length + 1);
  s.mem(2048);
  const sum = start.value + length.value,
    finish = BigInt.asUintN(s.elf.bits, sum);
  s.ranges.push({
    index: s.ranges.length,
    record_index: row.index,
    cie_index: cie.index,
    location: row.location,
    initial_location: start.pointer,
    start: h(start.value),
    end: h(finish),
    size: length.value.toString(),
    wraps_address_space: finish !== sum,
    size_location: length.pointer.location!,
    size_stored_hex: length.pointer.stored_hex,
    lsda,
    personality: cie.personality,
    instructions: s.block(cursor, end - cursor),
    section: null,
    symbol: null,
  });
  row.status = "decoded";
}
function* frames(
  s: State,
  selection: ReturnType<typeof select>,
): Generator<void, void, void> {
  const r = s.report.eh_frame,
    hdr = s.report.eh_frame_hdr;
  let view = selection.view;
  r.source_ids = selection.ids;
  r.status = selection.status;
  if (selection.ids.length) r.source = "section";
  const pointer = hdr.eh_frame_pointer;
  if (
    view === null &&
    !selection.ids.length &&
    pointer?.status === "resolved" &&
    pointer.address_hex !== null &&
    pointer.address_hex !== "0x0"
  ) {
    try {
      const address = BigInt(pointer.address_hex),
        offset = s.map(address, 1);
      if (offset === null)
        throw new RecordProblem(
          "The header frame pointer does not map to admitted source bytes.",
        );
      const windows = s.loads
        .filter(
          (p) =>
            address >= p.virtualAddress &&
            address - p.virtualAddress < p.size &&
            p.offset + address - p.virtualAddress === BigInt(offset),
        )
        .map((p) => Number(p.size - (address - p.virtualAddress)));
      if (!windows.length)
        throw new RecordProblem(
          "A header-only frame pointer has no qualified PT_LOAD read window.",
        );
      view = {
        offset,
        bytes: windows.reduce((maximum, n) => Math.max(maximum, n), 0),
        address,
        bounded: false,
        declaration: null,
      };
      r.source = "header";
      r.status = "present";
      r.extent = "load-window";
    } catch (cause) {
      if (!(cause instanceof RecordProblem)) throw cause;
      r.status = "incomplete";
      s.issue(
        "header_frame_unmapped",
        "mapping",
        cause.message,
        pointer.location,
      );
    }
  }
  if (view === null) {
    if (r.status === "unknown")
      s.issue(
        "frame_presence_unknown",
        "frame",
        "No named frame or usable header pointer establishes .eh_frame presence.",
      );
    return;
  }
  r.location = { offset: view.offset, bytes: view.bytes };
  r.address_hex = view.address === null ? null : h(view.address);
  r.extent = view.bounded ? "section" : "load-window";
  r.terminated = false;
  if (
    pointer?.status === "resolved" &&
    pointer.address_hex !== null &&
    view.address !== null &&
    BigInt(pointer.address_hex) !== view.address
  )
    s.issue(
      "header_frame_pointer_disagreement",
      "header",
      "The header's frame pointer does not identify the selected frame declaration.",
      pointer.location,
    );
  const end = view.offset + view.bytes;
  let cursor = view.offset,
    tableBound: number | null = null;
  if (
    !view.bounded &&
    hdr.table_complete &&
    hdr.search_order === "sorted" &&
    hdr.rows.length &&
    hdr.rows.every(
      (row) =>
        row.fde_offset !== null &&
        row.fde_offset >= view!.offset &&
        row.fde_offset < end,
    )
  )
    for (const row of hdr.rows)
      tableBound = Math.max(tableBound ?? 0, row.fde_offset!);
  while (cursor < end) {
    if (tableBound !== null && cursor > tableBound) {
      r.stop_reason = "header-bound";
      r.extent = "header-index";
      break;
    }
    const at = cursor;
    let row: RecordRow | undefined,
      next: number | null = null;
    try {
      const initial = s.u(at, 4, end);
      let prefix = 4,
        length = initial;
      if (initial === 0n) {
        row = s.record(at, 4);
        row.kind = "terminator";
        row.length_format = "32-bit";
        row.length_hex = "0x0";
        row.status = "decoded";
        cursor += 4;
        r.terminated = true;
        r.stop_reason = "terminator";
        if (
          view.bounded &&
          selection.status === "present" &&
          s.bytes.subarray(cursor, end).some((byte) => byte !== 0)
        )
          s.issue(
            "frame_after_terminator",
            "frame",
            "Nonzero bytes follow the terminator inside the declared frame section.",
            { offset: cursor, bytes: end - cursor },
          );
        break;
      }
      if (initial >= 0xfffffff0n && initial !== 0xffffffffn) {
        row = s.record(at, 4);
        row.length_format = "32-bit";
        row.length_hex = h(initial);
        throw new RecordProblem(
          "The initial EH record length uses a reserved DWARF marker.",
        );
      }
      if (initial === 0xffffffffn) {
        length = s.u(at + 4, 8, end);
        prefix = 12;
      }
      if (length > BigInt(end - at - prefix)) {
        row = s.record(at, end - at);
        row.length_format = prefix === 12 ? "64-bit" : "32-bit";
        row.length_hex = h(length);
        throw new RecordProblem(
          "A declared EH record extends beyond its admitted frame window.",
        );
      }
      next = at + prefix + Number(length);
      row = s.record(at, next - at);
      row.length_format = prefix === 12 ? "64-bit" : "32-bit";
      row.length_hex = h(length);
      if (s.encoded(at, next - at))
        throw new RecordProblem(
          "The frame record aliases encoded SHF_COMPRESSED bytes.",
        );
      const id = s.u(at + prefix, 4, next);
      if (id === 0n) {
        row.kind = "cie";
        s.admit("max_ranges", s.report.coverage.examined_cie_records + 1);
        s.report.coverage.examined_cie_records++;
        decodeCie(s, view, row, at + prefix + 4, next);
        row.status = "decoded";
      } else {
        row.kind = "fde";
        s.admit("max_ranges", s.report.coverage.examined_fde_records + 1);
        s.report.coverage.examined_fde_records++;
        row.cie_pointer_hex = h(id);
        const target = BigInt(at + prefix) - id;
        if (target < 0n)
          throw new RecordProblem("The backward CIE pointer leaves the file.");
        row.cie_offset = Number(target);
        const cie = s.cieAt.get(Number(target));
        if (cie === undefined)
          throw new RecordProblem(
            "The FDE does not reference a previously decoded CIE record.",
          );
        decodeFde(s, view, row, at + prefix + 4, next, cie);
      }
      cursor = next;
    } catch (cause) {
      if (!(cause instanceof RecordProblem)) throw cause;
      if (row === undefined) row = s.record(at, Math.min(end - at, 12));
      row.reason = cause.message;
      s.issue("frame_record_unavailable", "frame", cause.message, row.location);
      r.status = "incomplete";
      if (!view.bounded || next === null) {
        cursor = next ?? end;
        r.stop_reason =
          next === null ? "malformed-record" : "unsupported-record";
        break;
      }
      cursor = next;
    }
    s.active();
    yield;
  }
  if (r.stop_reason === null) {
    r.stop_reason = view.bounded ? "section-end" : "window-end";
    if (!view.bounded) {
      r.status = "incomplete";
      s.issue(
        "unbounded_frame_extent",
        "frame",
        "The load window ended without a terminator or complete header index bound; the frame extent is unknown.",
        r.location,
      );
    }
  }
  r.examined_bytes = cursor - view.offset;
  if (!view.bounded)
    r.location = { offset: view.offset, bytes: r.examined_bytes };
}
function agreement(s: State): void {
  const header = s.report.eh_frame_hdr;
  if (!header.table_complete || header.status !== "present") return;
  const pointerMatches =
    header.eh_frame_pointer?.status === "resolved" &&
    header.eh_frame_pointer.address_hex === s.report.eh_frame.address_hex;
  const byOffset = new Map(s.ranges.map((r) => [r.location.offset, r.start])),
    claimed = new Set<number>();
  let match =
    pointerMatches &&
    header.search_order === "sorted" &&
    header.rows.length === s.ranges.length;
  for (const row of header.rows) {
    if (
      row.fde_offset === null ||
      claimed.has(row.fde_offset) ||
      row.initial_location.status !== "resolved" ||
      byOffset.get(row.fde_offset) !== row.initial_location.address_hex
    )
      match = false;
    if (row.fde_offset !== null) claimed.add(row.fde_offset);
  }
  header.agreement = match ? "agree" : "disagree";
  if (!match)
    s.issue(
      "header_frame_disagreement",
      "header",
      "Search order, count, starts, distinct FDE identities or the frame pointer disagree with the decoded frame inventory.",
      header.location,
    );
}

type SymbolCandidate = {
  section: Section;
  index: number;
  location: Span;
  nameAt: number;
  nameBytes: number;
  type: number;
  binding: number;
  score: number;
};
function* symbols(
  s: State,
): Generator<void, Map<bigint, SymbolCandidate>, void> {
  const wanted = new Set(s.ranges.map((r) => BigInt(r.start))),
    found = new Map<bigint, SymbolCandidate>();
  s.mem(128 + wanted.size * 64);
  if (!wanted.size) return found;
  const width = s.elf.bits === 64 ? 24 : 16;
  for (const sec of s.sections) {
    if (sec.type !== 2 && sec.type !== 11) continue;
    if (
      (sec.flags & 0x800n) !== 0n ||
      (sec.entrySize !== 0n && sec.entrySize !== BigInt(width)) ||
      sec.offset > BigInt(s.bytes.length) - sec.size
    ) {
      s.issue(
        "symbol_table_unavailable",
        "symbols",
        "A symbol table has encoded/out-of-file bytes or an unqualified entry width.",
      );
      continue;
    }
    if (sec.size % BigInt(width) !== 0n)
      s.issue(
        "symbol_partial_record",
        "symbols",
        "The symbol table ends with an incomplete record.",
        s.span(sec),
      );
    const strings = s.sections[sec.link];
    if (
      strings === undefined ||
      strings.type !== 3 ||
      (strings.flags & 0x800n) !== 0n ||
      strings.offset > BigInt(s.bytes.length) - strings.size
    ) {
      s.issue(
        "symbol_strings_unavailable",
        "symbols",
        "A symbol table has no uncompressed wholly file-backed linked SHT_STRTAB.",
        s.span(sec),
      );
      continue;
    }
    const names = new Map<number, { at: number; bytes: number } | null>(),
      stringsEnd = Number(strings.offset + strings.size),
      count = Number(sec.size / BigInt(width));
    for (let index = 0; index < count; index++) {
      s.admit("max_symbols", s.report.coverage.examined_symbols + 1);
      s.report.coverage.examined_symbols++;
      const at = Number(sec.offset) + index * width,
        info = Number(s.u(at + (s.elf.bits === 64 ? 4 : 12), 1)),
        type = info & 15,
        section = Number(s.u(at + (s.elf.bits === 64 ? 6 : 14), 2));
      if ((type === 0 || type === 2 || type === 10) && section !== 0) {
        if (section >= 0xff00 && section !== 0xfff1) {
          if (section === 0xffff)
            s.issue(
              "symbol_extended_index_unknown",
              "symbols",
              "A symbol uses an extended section index; this naming scan leaves its ownership unknown.",
              { offset: at, bytes: width },
            );
        } else {
          let value = s.elf.bits === 64 ? s.u(at + 8, 8) : s.u(at + 4, 4);
          if (s.elf.type === 1 && section !== 0xfff1) {
            const owner = s.sections[section];
            if (owner === undefined) {
              s.issue(
                "symbol_owner_unknown",
                "symbols",
                "A relocatable symbol references an unavailable section.",
                { offset: at, bytes: width },
              );
              continue;
            }
            value += owner.address;
          }
          if (wanted.has(value)) {
            const offset = Number(s.u(at, 4));
            let name = names.get(offset);
            if (name === undefined) {
              const start = Number(strings.offset) + offset,
                zero =
                  BigInt(offset) < strings.size
                    ? s.bytes.subarray(start, stringsEnd).indexOf(0)
                    : -1;
              name = zero < 0 ? null : { at: start, bytes: zero };
              names.set(offset, name);
              s.mem(128);
            }
            if (name === null)
              s.issue(
                "symbol_name_unreadable",
                "symbols",
                "An exact-start symbol has no terminated name inside its linked table.",
                { offset: at, bytes: width },
              );
            else if (name.bytes) {
              const score =
                  (type === 2 ? 4 : type === 10 ? 2 : 0) +
                  (sec.type === 2 ? 1 : 0),
                prior = found.get(value);
              if (prior === undefined || score > prior.score) {
                s.mem(384);
                found.set(value, {
                  section: sec,
                  index,
                  location: { offset: at, bytes: width },
                  nameAt: name.at,
                  nameBytes: name.bytes,
                  type,
                  binding: info >> 4,
                  score,
                });
              }
            }
          }
        }
      }
      if ((index & 255) === 0) {
        s.active();
        yield;
      }
    }
  }
  return found;
}
function finish(s: State, names: Map<bigint, SymbolCandidate>): Report {
  const r = s.report;
  r.coverage.total_cies = s.cies.length;
  r.coverage.total_ranges = s.ranges.length;
  r.coverage.examined_records = r.records.length;
  r.coverage.ranges_with_symbols = s.ranges.filter((row) =>
    names.has(BigInt(row.start)),
  ).length;
  r.coverage.ranges_without_symbols =
    s.ranges.length - r.coverage.ranges_with_symbols;
  const rows =
      s.input.offset >= s.ranges.length
        ? []
        : s.ranges.slice(s.input.offset, s.input.offset + s.input.limit),
    selectedCies = new Set<number>();
  s.mem(256 + rows.length * 1024);
  for (const row of rows) {
    selectedCies.add(row.cie_index);
    const address = BigInt(row.start),
      sec = s.sections.find(
        (sec) =>
          (sec.flags & 2n) !== 0n &&
          address >= sec.address &&
          address - sec.address < sec.size,
      );
    if (sec !== undefined) {
      s.mem(256 + (sec.name?.text.length ?? 0) * 10);
      row.section = { index: sec.index, name: sec.name };
    }
    const symbol = names.get(address);
    if (symbol !== undefined)
      row.symbol = {
        table_index: symbol.section.index,
        symbol_index: symbol.index,
        location: symbol.location,
        name: s.text(symbol.nameAt, symbol.nameBytes),
        type: symbol.type,
        binding: symbol.binding,
        is_ifunc_resolver: symbol.type === 10,
      };
  }
  r.ranges = rows;
  r.cies = s.cies
    .filter((cie) => selectedCies.has(cie.index))
    .map(({ hasZ: _hasZ, ...cie }) => cie);
  r.page = {
    offset: s.input.offset,
    limit: s.input.limit,
    returned: rows.length,
    total: s.ranges.length,
    next_offset:
      s.input.offset + rows.length < s.ranges.length
        ? s.input.offset + rows.length
        : null,
  };
  r.coverage.status = r.issues.length ? "partial" : "complete";
  return r;
}

/** Cooperatively inspect serialized records only; no target or external-file effects. */
export function* readElfUnwindRangesSteps(
  bytes: Buffer,
  artifact: Report["artifact"],
  input: Input,
  signal?: AbortSignal,
): Generator<void, Report, void> {
  signal?.throwIfAborted();
  const framed = readElfStructure(bytes);
  if (!framed.ok)
    throw new ElfUnwindParseError(
      framed.error.kind,
      framed.error.message,
      undefined,
      undefined,
      undefined,
      { cause: framed.error },
    );
  if (
    framed.value.type !== 1 &&
    framed.value.type !== 2 &&
    framed.value.type !== 3
  )
    throw new ElfUnwindParseError(
      "unsupported",
      "Unwind ranges are qualified only for ELF ET_REL, ET_EXEC and ET_DYN declarations.",
    );
  const s = new State(bytes, framed.value, input, artifact, signal);
  yield* directory(s);
  yield* bases(s);
  if (s.elf.type === 1)
    s.issue(
      "relocations_unapplied",
      "frame",
      "ET_REL relocations are not applied; decoded values are serialized/unrelocated coordinates, not runtime function locations.",
    );
  const hdr = select(s, "eh_frame_hdr"),
    frame = select(s, "eh_frame"),
    debug = select(s, "debug_frame");
  s.report.debug_frame = {
    status: debug.status,
    source_ids: debug.ids,
    location:
      debug.view === null
        ? null
        : { offset: debug.view.offset, bytes: debug.view.bytes },
  };
  yield* header(s, hdr);
  yield* frames(s, frame);
  agreement(s);
  const named = yield* symbols(s);
  s.active();
  return finish(s, named);
}
