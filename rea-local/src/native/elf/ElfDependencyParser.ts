import {
  readElfStructure,
  ElfStructureError,
  type ElfStructure,
} from "../../domain/elfStructure.js";
import type {
  ElfDependencies,
  InspectElfDependenciesInput,
} from "../../domain/native/elfDependencies.js";

type Report = ElfDependencies;
type Span = { offset: number; bytes: number };
type Section = ReturnType<ElfStructure["section"]> & { index: number };
type Load = ReturnType<ElfStructure["program"]>;
type Entry = { index: number; tag: bigint; value: bigint; location: Span };
type View = {
  address: bigint;
  offset: number;
  bytes: number;
  record: Report["tables"][number];
};
type Input = InspectElfDependenciesInput;

/** Expected source, format, admission or cancellation failure. */
export class ElfDependencyParseError extends Error {
  constructor(
    readonly kind: "malformed" | "unsupported" | "limit" | "cancelled",
    message: string,
    readonly limit?: string,
    readonly maximum?: number,
    readonly required?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ElfDependencyParseError";
  }
}
class TableUnavailable extends Error {}
const h = (n: bigint | number): string => "0x" + n.toString(16);
const TAGS: Readonly<Record<number, string>> = {
  0: "DT_NULL",
  1: "DT_NEEDED",
  4: "DT_HASH",
  5: "DT_STRTAB",
  6: "DT_SYMTAB",
  10: "DT_STRSZ",
  11: "DT_SYMENT",
  14: "DT_SONAME",
  15: "DT_RPATH",
  16: "DT_SYMBOLIC",
  22: "DT_TEXTREL",
  24: "DT_BIND_NOW",
  29: "DT_RUNPATH",
  30: "DT_FLAGS",
  34: "DT_SYMTAB_SHNDX",
  39: "DT_SYMTABSZ",
  0x6ffffef5: "DT_GNU_HASH",
  0x6ffffefb: "DT_DEPAUDIT",
  0x6ffffefc: "DT_AUDIT",
  0x6ffffff0: "DT_VERSYM",
  0x6ffffffb: "DT_FLAGS_1",
  0x6ffffffc: "DT_VERDEF",
  0x6ffffffd: "DT_VERDEFNUM",
  0x6ffffffe: "DT_VERNEED",
  0x6fffffff: "DT_VERNEEDNUM",
  0x7ffffffd: "DT_AUXILIARY",
  0x7fffffff: "DT_FILTER",
};
const UNIQUE = [
  4, 5, 6, 10, 11, 14, 15, 29, 30, 34, 39, 0x6ffffef5, 0x6ffffff0, 0x6ffffffb,
  0x6ffffffc, 0x6ffffffd, 0x6ffffffe, 0x6fffffff,
];
const RELEVANT = new Set([
  3, 5, 6, 11, 18, 0x6ffffff6, 0x6ffffffd, 0x6ffffffe, 0x6fffffff,
]);
const DF = [
  [1, "ORIGIN"],
  [2, "SYMBOLIC"],
  [4, "TEXTREL"],
  [8, "BIND_NOW"],
  [16, "STATIC_TLS"],
] as const;
const DF1 = [
  [1, "NOW"],
  [2, "GLOBAL"],
  [4, "GROUP"],
  [8, "NODELETE"],
  [16, "LOADFLTR"],
  [32, "INITFIRST"],
  [64, "NOOPEN"],
  [128, "ORIGIN"],
  [256, "DIRECT"],
  [512, "TRANS"],
  [1024, "INTERPOSE"],
  [2048, "NODEFLIB"],
  [4096, "NODUMP"],
  [8192, "CONFALT"],
  [16384, "ENDFILTEE"],
  [32768, "DISPRELDNE"],
  [65536, "DISPRELPND"],
  [131072, "NODIRECT"],
  [262144, "IGNMULDEF"],
  [524288, "NOKSYMS"],
  [1048576, "NOHDR"],
  [2097152, "EDITED"],
  [4194304, "NORELOC"],
  [8388608, "SYMINTPOSE"],
  [16777216, "GLOBAUDIT"],
  [33554432, "SINGLETON"],
  [67108864, "STUB"],
  [134217728, "PIE"],
  [268435456, "KMOD"],
  [536870912, "WEAKFILTER"],
  [1073741824, "NOCOMMON"],
] as const;
const LIMITATIONS = [
  "This is a serialized ELF load-time declaration inventory, not loader execution, dependency resolution, ABI compatibility or an atomic view of a running process.",
  "Only the explicit source file is read. No library, interpreter, target-derived filename, environment search path, loader cache or network endpoint is opened.",
  "Dynamic tags select load-time tables. Section headers can bound matching declarations but unreferenced sections never supply missing dynamic tags.",
  "Names retain Latin1 text and original bytes; original text encoding is unknown. Search tokens and empty colon-separated path components are not expanded or resolved.",
  "GNU hash symbol bounds are derived under the GNU hash layout profile; hash content/name correctness and unreachable or hidden records outside the admitted inventory are not independently established.",
  "Numeric namespace maxima are derived only from recorded requirement names; they do not establish library availability, runtime compatibility or a minimum operating-system version.",
  "Unknown dynamic tags are retained without interpretation. dlopen/dlsym behavior, relocation binding, transitive libraries, vendor-specific tables and executable loadability are not established.",
];
class State {
  used = 0;
  versions = 0;
  hashEntries = 0;
  readonly loads: Load[] = [];
  readonly sections: Section[] = [];
  readonly entries: Entry[] = [];
  readonly byTag = new Map<bigint, Entry[]>();
  readonly strings = new Map<
    bigint,
    { value: Report["needed"][number]["name"]; cost: number }
  >();
  readonly report: Report;
  dynstr: View | null = null;
  constructor(
    readonly bytes: Buffer,
    readonly elf: ElfStructure,
    readonly input: Input,
    artifact: Report["artifact"],
    readonly signal?: AbortSignal,
  ) {
    this.mem(8192 + artifact.path.length * 16);
    this.report = {
      artifact,
      format: elf.bits === 32 ? "elf32" : "elf64",
      byte_order: elf.little ? "little" : "big",
      machine: elf.machine,
      type: elf.type,
      interpreters: [],
      section_declarations: [],
      dynamic: {
        status: "absent",
        program_index: null,
        location: null,
        terminated: null,
        entries: [],
      },
      needed: [],
      sonames: [],
      auxiliary: [],
      filters: [],
      audit: [],
      depaudit: [],
      rpaths: [],
      runpaths: [],
      flags: [],
      flags_1: [],
      tables: [],
      version_requirements: [],
      version_definitions: [],
      derived_version_maxima: [],
      symbols: {
        status: "absent",
        location: null,
        selected_count: null,
        count_candidates: [],
        examined: 0,
      },
      imports: [],
      coverage: {
        status: "complete",
        examined_dynamic_entries: 0,
        examined_needed: 0,
        examined_version_records: 0,
        examined_symbols: 0,
        examined_imports: 0,
      },
      issues: [],
      limitations: [...LIMITATIONS],
    };
  }
  active(): void {
    if (this.signal?.aborted)
      throw new ElfDependencyParseError(
        "cancelled",
        "ELF dependency inspection cancelled.",
        undefined,
        undefined,
        undefined,
        { cause: this.signal.reason },
      );
  }
  limit(key: keyof Input, required: number): void {
    this.active();
    const maximum = this.input[key];
    if (typeof maximum !== "number" || required > maximum)
      throw new ElfDependencyParseError(
        "limit",
        `ELF dependency work exceeds ${key}.`,
        key,
        typeof maximum === "number" ? maximum : 0,
        required,
      );
  }
  mem(n: number): void {
    const required = this.used + n;
    if (!Number.isSafeInteger(required))
      throw new ElfDependencyParseError(
        "limit",
        "Expanded ELF dependency representation cannot be indexed safely.",
        "max_decoded_bytes",
        this.input.max_decoded_bytes,
      );
    this.limit("max_decoded_bytes", required);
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
  u16(at: number): number {
    return this.elf.little
      ? this.bytes.readUInt16LE(at)
      : this.bytes.readUInt16BE(at);
  }
  u32(at: number): number {
    return this.elf.little
      ? this.bytes.readUInt32LE(at)
      : this.bytes.readUInt32BE(at);
  }
  word(at: number): bigint {
    return this.elf.bits === 32
      ? BigInt(this.u32(at))
      : this.elf.little
        ? this.bytes.readBigUInt64LE(at)
        : this.bytes.readBigUInt64BE(at);
  }
  values(tag: number): Entry[] {
    return this.byTag.get(BigInt(tag)) ?? [];
  }
  one(tag: number): Entry | null {
    const all = this.values(tag),
      first = all[0];
    return first !== undefined && all.every((e) => e.value === first.value)
      ? first
      : null;
  }
  mapped(address: bigint, length: number): Span {
    if (!Number.isSafeInteger(length) || length < 0)
      throw new TableUnavailable("Unrepresentable mapping length.");
    let offset: bigint | null = null;
    for (const load of this.loads)
      if (
        address >= load.virtualAddress &&
        address - load.virtualAddress <= load.size - BigInt(length)
      ) {
        const at = load.offset + address - load.virtualAddress;
        if (offset !== null && offset !== at)
          throw new TableUnavailable("Conflicting PT_LOAD file mappings.");
        offset = at;
      }
    if (offset === null)
      throw new TableUnavailable(
        "The virtual range is not wholly file-backed by PT_LOAD.",
      );
    const end = address + BigInt(length);
    for (const load of this.loads) {
      const lo = address > load.virtualAddress ? address : load.virtualAddress,
        hi =
          end < load.virtualAddress + load.memorySize
            ? end
            : load.virtualAddress + load.memorySize;
      if (lo >= hi) continue;
      if (
        hi > load.virtualAddress + load.size ||
        load.offset + lo - load.virtualAddress !== offset + lo - address
      )
        throw new TableUnavailable(
          "Overlapping PT_LOAD declarations disagree on the file bytes or zero-filled memory.",
        );
    }
    return this.elf.range(offset, BigInt(length), "Mapped ELF table");
  }
  check(view: View, relative: number, length: number): Span {
    if (relative < 0 || length < 0 || relative > view.bytes - length)
      throw new TableUnavailable(
        "The record extends beyond its admitted table window.",
      );
    const span = this.mapped(view.address + BigInt(relative), length);
    if (span.offset !== view.offset + relative)
      throw new TableUnavailable(
        "The table changes file mapping within a record.",
      );
    if (
      this.sections.some(
        (sec) =>
          sec.type !== 8 &&
          (sec.flags & 0x800n) !== 0n &&
          BigInt(span.offset) < sec.offset + sec.size &&
          sec.offset < BigInt(span.offset + span.bytes),
      )
    )
      throw new TableUnavailable(
        "Encoded SHF_COMPRESSED section bytes need separately qualified decoding.",
      );
    return span;
  }
  table(
    kind: string,
    tag: number,
    minimum: number,
    sectionType?: number,
  ): View | null {
    this.mem(384);
    const selected = this.one(tag),
      declared = this.values(tag).length > 0;
    const record: Report["tables"][number] = {
      kind,
      virtual_address_hex: selected === null ? null : h(selected.value),
      location: null,
      section_indices: [],
      status: declared ? "unavailable" : "absent",
      reason: declared ? "ambiguous_dynamic_tag" : null,
    };
    this.report.tables.push(record);
    if (selected === null) return null;
    try {
      const loc = this.mapped(selected.value, minimum);
      let available = 0;
      for (const load of this.loads)
        if (
          selected.value >= load.virtualAddress &&
          selected.value - load.virtualAddress < load.size
        ) {
          const at = load.offset + selected.value - load.virtualAddress;
          if (at === BigInt(loc.offset)) {
            const n = Number(
              load.size - (selected.value - load.virtualAddress),
            );
            if (n > available) available = n;
          }
        }
      const matching: Section[] = [];
      if (sectionType !== undefined)
        for (const sec of this.sections.filter(
          (sec) => sec.type === sectionType,
        )) {
          if (
            sec.address !== selected.value &&
            sec.offset !== BigInt(loc.offset)
          )
            continue;
          if (
            sec.address !== selected.value ||
            sec.offset !== BigInt(loc.offset)
          ) {
            this.issue(
              "section_disagrees",
              "mapping",
              `${kind} section ${sec.index} does not identify the dynamic table's mapped address/bytes.`,
            );
            continue;
          }
          if (sec.size > BigInt(this.bytes.length) - sec.offset) {
            this.issue(
              "section_outside_file",
              "mapping",
              `${kind} section ${sec.index} extends past the source; its bound is not used.`,
            );
            continue;
          }
          matching.push(sec);
        }
      if (matching.length) {
        const sizes = new Set(matching.map((sec) => sec.size.toString()));
        if (sizes.size === 1) {
          const size = Number(matching[0]!.size);
          available = Math.min(available, size);
          record.section_indices = matching.map((sec) => sec.index);
        } else
          this.issue(
            "conflicting_section_bounds",
            "mapping",
            `${kind} sections disagree on their table bounds.`,
          );
      }
      record.location = { offset: loc.offset, bytes: available };
      record.status = "present";
      record.reason = null;
      const view = {
        address: selected.value,
        offset: loc.offset,
        bytes: available,
        record,
      };
      this.check(view, 0, minimum);
      return view;
    } catch (cause) {
      if (!(cause instanceof TableUnavailable)) throw cause;
      record.status = "unavailable";
      record.reason = cause.message;
      this.issue(
        "table_unavailable",
        kind.includes("version") ? "versions" : "mapping",
        `${kind}: ${cause.message}`,
        selected.location,
      );
      return null;
    }
  }
  name(offset: bigint): Report["needed"][number]["name"] {
    const cached = this.strings.get(offset);
    if (cached !== undefined) {
      this.mem(cached.cost);
      return cached.value;
    }
    const value: Report["needed"][number]["name"] = {
      offset_hex: h(offset),
      text: null,
      bytes_hex: null,
      encoding: "latin1",
      location: null,
      reason: null,
    };
    let cost = 256;
    try {
      const view = this.dynstr;
      if (view === null || offset >= BigInt(view.bytes))
        throw new TableUnavailable(
          "The dynamic string offset has no admitted DT_STRTAB/DT_STRSZ bytes.",
        );
      const start = Number(offset),
        tail = this.bytes.subarray(
          view.offset + start,
          view.offset + view.bytes,
        ),
        end = tail.indexOf(0);
      const length = end < 0 ? tail.length : end;
      this.check(view, start, length + (end < 0 ? 0 : 1));
      cost += length * 10;
      this.mem(cost);
      value.location = {
        offset: view.offset + start,
        bytes: length + (end < 0 ? 0 : 1),
      };
      value.bytes_hex = tail.subarray(0, length).toString("hex");
      if (end < 0)
        throw new TableUnavailable(
          "The dynamic string is not NUL-terminated inside DT_STRSZ.",
        );
      value.text = tail.subarray(0, length).toString("latin1");
    } catch (cause) {
      if (!(cause instanceof TableUnavailable)) throw cause;
      value.reason = cause.message;
      if (value.location === null) this.mem(cost);
      this.issue("name_unreadable", "names", cause.message, value.location);
    }
    this.strings.set(offset, { value, cost });
    return value;
  }
  versionRecord(): void {
    this.limit("max_versions", this.versions + 1);
    this.mem(512);
    this.versions++;
  }
  hashWork(): void {
    this.limit("max_hash_entries", this.hashEntries + 1);
    this.hashEntries++;
  }
  finish(): Report {
    const r = this.report;
    r.coverage = {
      status: r.issues.length ? "partial" : "complete",
      examined_dynamic_entries: r.dynamic.entries.length,
      examined_needed: r.needed.length,
      examined_version_records: this.versions,
      examined_symbols: r.symbols.examined,
      examined_imports: r.imports.length,
    };
    return r;
  }
}
const tableIssue = (
  s: State,
  view: View,
  cause: unknown,
  facet: Report["issues"][number]["facet"],
): void => {
  if (!(cause instanceof TableUnavailable)) throw cause;
  s.issue(
    "malformed_table",
    facet,
    `${view.record.kind}: ${cause.message}`,
    view.record.location,
  );
};

function* hashCounts(s: State): Generator<void, void, void> {
  const sysv = s.table("sysv-hash", 4, 8, 5);
  if (sysv !== null)
    try {
      s.hashWork();
      s.hashWork();
      const nb = s.u32(sysv.offset),
        nc = s.u32(sysv.offset + 4);
      s.check(sysv, 0, 8 + 4 * (nb + nc));
      s.mem(256);
      s.report.symbols.count_candidates.push({
        kind: "sysv-hash",
        count: nc,
        location: { offset: sysv.offset, bytes: 8 },
      });
    } catch (cause) {
      tableIssue(s, sysv, cause, "symbols");
    }
  const gnu = s.table("gnu-hash", 0x6ffffef5, 16, 0x6ffffff6);
  if (gnu !== null)
    try {
      for (let i = 0; i < 4; i++) s.hashWork();
      const nb = s.u32(gnu.offset),
        first = s.u32(gnu.offset + 4),
        bloom = s.u32(gnu.offset + 8);
      if (bloom === 0 || (BigInt(bloom) & (BigInt(bloom) - 1n)) !== 0n)
        throw new TableUnavailable(
          "GNU hash bloom size is not a nonzero power of two.",
        );
      const buckets = 16 + bloom * (s.elf.bits / 8);
      s.check(gnu, 0, buckets + nb * 4);
      let highest = 0;
      for (let i = 0; i < nb; i++) {
        s.hashWork();
        const n = s.u32(gnu.offset + buckets + i * 4);
        if (n !== 0 && n < first)
          throw new TableUnavailable("GNU hash bucket precedes symoffset.");
        if (n > highest) highest = n;
        if ((i & 255) === 0) {
          s.active();
          yield;
        }
      }
      let count = first;
      if (highest !== 0) {
        let index = highest;
        const chains = buckets + nb * 4;
        for (; ; index++) {
          s.hashWork();
          const at = chains + (index - first) * 4;
          s.check(gnu, at, 4);
          const value = s.u32(gnu.offset + at);
          if (value & 1) {
            count = index + 1;
            break;
          }
          if ((index & 255) === 0) {
            s.active();
            yield;
          }
        }
      }
      s.mem(256);
      s.report.symbols.count_candidates.push({
        kind: "gnu-hash-derived",
        count,
        location: { offset: gnu.offset, bytes: 16 },
      });
    } catch (cause) {
      tableIssue(s, gnu, cause, "symbols");
    }
}

const FLAG_NAMES = (
  raw: bigint,
  bits: readonly (readonly [number, string])[],
) => {
  const names: string[] = [];
  let unknown = raw;
  for (const [bit, label] of bits)
    if ((raw & BigInt(bit)) !== 0n) {
      names.push(label);
      unknown &= ~BigInt(bit);
    }
  return { raw_hex: h(raw), names, unrecognized_hex: h(unknown) };
};
const NAMED_TAGS = [
  [1, "needed"],
  [14, "sonames"],
  [0x7ffffffd, "auxiliary"],
  [0x7fffffff, "filters"],
  [0x6ffffefc, "audit"],
  [0x6ffffefb, "depaudit"],
] as const;
function* namesAndFlags(s: State): Generator<void, void, void> {
  for (const [tag, field] of NAMED_TAGS)
    for (const d of s.values(tag)) {
      if (tag === 1) s.limit("max_needed", s.report.needed.length + 1);
      s.mem(256);
      const name = s.name(d.value);
      if (name.text === "")
        s.issue(
          "empty_dynamic_name",
          "names",
          `${TAGS[tag]} names an empty string.`,
          name.location,
        );
      const common = { dynamic_index: d.index, location: d.location, name };
      if (field === "needed")
        s.report.needed.push({ index: s.report.needed.length, ...common });
      else s.report[field].push(common);
      s.active();
      yield;
    }
  for (const [tag, field] of [
    [15, "rpaths"],
    [29, "runpaths"],
  ] as const)
    for (const d of s.values(tag)) {
      const name = s.name(d.value);
      const entries: string[] = [],
        tokens: Report["rpaths"][number]["tokens"] = [];
      if (name.text !== null) {
        s.mem(256 + name.text.length * 10);
        let parts = 1;
        for (const c of name.text) if (c === ":") parts++;
        s.mem(parts * 64);
        for (const part of name.text.split(":")) entries.push(part);
        for (const match of name.text.matchAll(
          /\$(?:\{(ORIGIN|LIB|PLATFORM)\}|(ORIGIN|LIB|PLATFORM)\b)/gu,
        )) {
          s.mem(128);
          tokens.push({
            name: (match[1] ?? match[2]) as "ORIGIN" | "LIB" | "PLATFORM",
            spelling: match[0],
            offset: match.index,
          });
        }
      }
      s.report[field].push({
        dynamic_index: d.index,
        location: d.location,
        name,
        entries,
        tokens,
      });
      s.active();
      yield;
    }
  for (const [tag, field, masks] of [
    [30, "flags", DF],
    [0x6ffffffb, "flags_1", DF1],
  ] as const)
    for (const d of s.values(tag)) {
      s.mem(2048);
      s.report[field].push({
        dynamic_index: d.index,
        location: d.location,
        ...FLAG_NAMES(d.value, masks),
      });
    }
}

type Constraint = { name: string | null; file: string | null };
function* versions(s: State): Generator<void, Map<number, Constraint[]>, void> {
  const lookup = new Map<number, Constraint[]>();
  for (const [kind, tag, numTag, type, headerBytes] of [
    ["version-requirements", 0x6ffffffe, 0x6fffffff, 0x6ffffffe, 16],
    ["version-definitions", 0x6ffffffc, 0x6ffffffd, 0x6ffffffd, 20],
  ] as const) {
    const view = s.table(kind, tag, headerBytes, type),
      num = s.one(numTag);
    if (view === null) {
      if (num !== null && num.value !== 0n)
        s.issue(
          "version_count_without_table",
          "versions",
          `${kind} has a nonzero count without an admitted dynamic table.`,
          num.location,
        );
      continue;
    }
    if (num === null)
      s.issue(
        "version_count_unavailable",
        "versions",
        `${kind} has no unique dynamic count; only the terminated record chain can be inspected.`,
        view.record.location,
      );
    const target = num?.value ?? null;
    let processed = 0n,
      relative = 0;
    const occupied: Span[] = [];
    const record = (at: number, length: number): Span => {
      const span = s.check(view, at, length);
      if (
        occupied.some(
          (old) =>
            span.offset < old.offset + old.bytes &&
            old.offset < span.offset + span.bytes,
        )
      )
        throw new TableUnavailable(
          "Version records overlap or revisit previously interpreted bytes.",
        );
      s.versionRecord();
      occupied.push(span);
      return span;
    };
    try {
      while (target === null || processed < target) {
        const loc = record(relative, headerBytes),
          at = loc.offset;
        processed++;
        if (s.u16(at) !== 1)
          throw new TableUnavailable(
            "Only GNU version record format1 is qualified.",
          );
        const isNeed = tag === 0x6ffffffe;
        const count = s.u16(at + (isNeed ? 2 : 6)),
          aux = s.u32(at + (isNeed ? 8 : 12)),
          next = s.u32(at + (isNeed ? 12 : 16));
        if (isNeed) {
          const file = s.name(BigInt(s.u32(at + 4))),
            row: Report["version_requirements"][number] = {
              index: s.report.version_requirements.length,
              location: loc,
              file,
              declared_count: count,
              versions: [],
            };
          s.report.version_requirements.push(row);
          if (count > 0 && aux < headerBytes)
            throw new TableUnavailable(
              "Version auxiliary records overlap their parent header.",
            );
          let child = relative + aux;
          for (let i = 0; i < count; i++) {
            const slot = record(child, 16),
              p = slot.offset,
              raw = s.u16(p + 6),
              flags = s.u16(p + 4),
              name = s.name(BigInt(s.u32(p + 8))),
              step = s.u32(p + 12);
            if (name.text === "")
              s.issue(
                "empty_version_name",
                "versions",
                "A GNU version requirement has an empty name.",
                slot,
              );
            row.versions.push({
              index: raw & 0x7fff,
              raw_index: raw,
              location: slot,
              hash_hex: h(s.u32(p)),
              flags_hex: h(flags),
              weak: (flags & 2) !== 0,
              name,
            });
            const group = lookup.get(raw & 0x7fff) ?? [];
            group.push({
              name: name.text === "" ? null : name.text,
              file: file.text === "" ? null : file.text,
            });
            lookup.set(raw & 0x7fff, group);
            if (i + 1 < count) {
              if (step < 16)
                throw new TableUnavailable(
                  "GNU requirement auxiliary links end early or overlap.",
                );
              child += step;
            } else if (step !== 0)
              s.issue(
                "extra_version_link",
                "versions",
                "The final requirement auxiliary record declares another link beyond its count.",
                slot,
              );
            s.active();
            yield;
          }
        } else {
          const raw = s.u16(at + 4),
            flags = s.u16(at + 2),
            row: Report["version_definitions"][number] = {
              index: s.report.version_definitions.length,
              location: loc,
              version_index: raw & 0x7fff,
              raw_version_index: raw,
              flags_hex: h(flags),
              hash_hex: h(s.u32(at + 8)),
              base: (flags & 1) !== 0,
              names: [],
            };
          s.report.version_definitions.push(row);
          if (count > 0 && aux < headerBytes)
            throw new TableUnavailable(
              "Definition auxiliary records overlap their parent header.",
            );
          let child = relative + aux;
          for (let i = 0; i < count; i++) {
            const slot = record(child, 8),
              p = slot.offset,
              name = s.name(BigInt(s.u32(p))),
              step = s.u32(p + 4);
            row.names.push({ location: slot, name });
            if (name.text === "")
              s.issue(
                "empty_version_name",
                "versions",
                "A GNU version definition has an empty name.",
                slot,
              );
            if (i + 1 < count) {
              if (step < 8)
                throw new TableUnavailable(
                  "Definition auxiliary links end early or overlap.",
                );
              child += step;
            } else if (step !== 0)
              s.issue(
                "extra_version_link",
                "versions",
                "The final definition auxiliary record declares another link beyond its count.",
                slot,
              );
            s.active();
            yield;
          }
        }
        if (target !== null && processed === target) {
          if (next !== 0)
            s.issue(
              "extra_version_link",
              "versions",
              `${kind} has another link after the declared record count.`,
              loc,
            );
          break;
        }
        if (next === 0) {
          if (target !== null && processed < target)
            s.issue(
              "short_version_chain",
              "versions",
              `${kind} chain ends before its dynamic count.`,
              loc,
            );
          break;
        }
        if (next < headerBytes)
          throw new TableUnavailable(
            "GNU version links overlap their parent header.",
          );
        relative += next;
        s.active();
        yield;
      }
    } catch (cause) {
      tableIssue(s, view, cause, "versions");
    }
  }
  return lookup;
}
const decimalPart = (n: string): string => n.replace(/^0+(?=.)/u, "");
const versionCompare = (a: readonly string[], b: readonly string[]): number => {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? "0",
      y = b[i] ?? "0";
    if (x.length !== y.length) return x.length < y.length ? -1 : 1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};
function maxima(s: State): void {
  const selected = new Map<
    string,
    { name: string; parts: string[]; indices: number[] }
  >();
  let ordinal = 0;
  for (const file of s.report.version_requirements)
    for (const requirement of file.versions) {
      const name = requirement.name.text,
        index = ordinal++;
      if (name === null) continue;
      const at = name.lastIndexOf("_");
      if (at <= 0) continue;
      const suffix = name.slice(at + 1);
      if (!/^[0-9]+(?:\.[0-9]+)*$/u.test(suffix)) continue;
      s.mem(256 + name.length * 8);
      let components = 1;
      for (const character of suffix) if (character === ".") components++;
      s.mem(components * 96);
      const parts = suffix.split(".").map(decimalPart),
        namespace = name.slice(0, at),
        prior = selected.get(namespace),
        order = prior === undefined ? 1 : versionCompare(parts, prior.parts);
      if (order > 0) selected.set(namespace, { name, parts, indices: [index] });
      else if (order === 0) {
        s.mem(16);
        prior!.indices.push(index);
      }
    }
  for (const [namespace, row] of selected)
    s.report.derived_version_maxima.push({
      namespace,
      maximum: row.name,
      evidence_kind: "derived",
      requirement_indices: row.indices,
    });
}
function* imports(
  s: State,
  requirements: Map<number, Constraint[]>,
): Generator<void, void, void> {
  const sym = s.table("symbols", 6, 0, 11);
  yield* hashCounts(s);
  if (sym === null) {
    if (
      s.values(6).length ||
      s.values(4).length ||
      s.values(0x6ffffef5).length
    ) {
      s.report.symbols.status = "unavailable";
      s.issue(
        "symbol_table_unavailable",
        "symbols",
        "A dynamic symbol/hash declaration has no admitted DT_SYMTAB bytes.",
      );
    }
    return;
  }
  const width = s.elf.bits === 64 ? 24 : 16,
    ent = s.one(11);
  s.report.symbols.status = "unavailable";
  if (ent === null || ent.value !== BigInt(width)) {
    s.issue(
      "symbol_width_unqualified",
      "symbols",
      "DT_SYMENT is absent, ambiguous or disagrees with the ELF class.",
      sym.record.location,
    );
    return;
  }
  for (const index of sym.record.section_indices) {
    const sec = s.sections.find((sec) => sec.index === index)!;
    if (
      (sec.entrySize !== 0n && sec.entrySize !== BigInt(width)) ||
      sec.size % BigInt(width) !== 0n
    ) {
      s.issue(
        "symbol_section_width",
        "symbols",
        "The matching symbol section has an incompatible entry width or partial record.",
        sym.record.location,
      );
      continue;
    }
    s.mem(256);
    s.report.symbols.count_candidates.push({
      kind: "section",
      count: Number(sec.size / BigInt(width)),
      location: { offset: Number(sec.offset), bytes: Number(sec.size) },
    });
  }
  const declaredSize = s.one(39);
  if (declaredSize !== null) {
    if (
      declaredSize.value % BigInt(width) !== 0n ||
      declaredSize.value / BigInt(width) > 0xffffffffn
    )
      s.issue(
        "symbol_size_invalid",
        "symbols",
        "DT_SYMTABSZ does not identify a representable whole number of symbol records.",
        declaredSize.location,
      );
    else {
      s.mem(256);
      s.report.symbols.count_candidates.push({
        kind: "dt-symtabsz",
        count: Number(declaredSize.value / BigInt(width)),
        location: declaredSize.location,
      });
    }
  }
  const counts = s.report.symbols.count_candidates;
  if (!counts.length) {
    s.issue(
      "symbol_count_unavailable",
      "symbols",
      "No matching section, DT_SYMTABSZ or qualified hash bound establishes the symbol count.",
      sym.record.location,
    );
    return;
  }
  let selected = counts[0]!.count;
  for (const c of counts) {
    if (c.count !== counts[0]!.count)
      s.issue(
        "symbol_count_conflict",
        "symbols",
        "Dynamic symbol count declarations disagree; only their common admitted prefix is inspected.",
        c.location,
      );
    if (c.count < selected) selected = c.count;
  }
  s.report.symbols.selected_count = selected;
  const available = Math.floor(sym.bytes / width);
  if (selected > available) {
    s.issue(
      "short_symbol_table",
      "symbols",
      "The selected symbol count exceeds the admitted file-backed table; only complete prefix records are inspected.",
      sym.record.location,
    );
    selected = available;
  }
  s.report.symbols.status = "present";
  s.report.symbols.location = { offset: sym.offset, bytes: selected * width };
  const ver = s.table("symbol-versions", 0x6ffffff0, 0, 0x6fffffff),
    extended = s.table("symbol-section-indices", 34, 0, 18);
  if (ver !== null) {
    try {
      s.check(ver, 0, selected * 2);
    } catch (cause) {
      tableIssue(s, ver, cause, "versions");
    }
  }
  const resolved = new Map<
    number,
    {
      status: "resolved" | "unknown" | "ambiguous";
      name: string | null;
      file: string | null;
      reason: string | null;
    }
  >();
  const version = (index: number): Report["imports"][number]["version"] => {
    const empty = {
      status: "unversioned" as const,
      index: null,
      hidden: null,
      name: null,
      file: null,
      location: null,
      reason: null,
    };
    if (s.values(0x6ffffff0).length === 0) return empty;
    if (ver === null)
      return {
        ...empty,
        status: "unknown",
        reason: "version_table_unavailable",
      };
    try {
      const loc = s.check(ver, index * 2, 2),
        raw = s.u16(loc.offset),
        id = raw & 0x7fff;
      if (id <= 1)
        return {
          ...empty,
          index: id,
          hidden: (raw & 0x8000) !== 0,
          location: loc,
        };
      let answer = resolved.get(id);
      if (answer === undefined) {
        const rows = requirements.get(id) ?? [],
          first = rows[0];
        let unknown = first === undefined,
          ambiguous = false;
        for (const row of rows) {
          if (row.name === null || row.file === null) unknown = true;
          if (
            first !== undefined &&
            (row.name !== first.name || row.file !== first.file)
          )
            ambiguous = true;
        }
        answer = {
          status: unknown ? "unknown" : ambiguous ? "ambiguous" : "resolved",
          name: unknown || ambiguous ? null : first!.name,
          file: unknown || ambiguous ? null : first!.file,
          reason: unknown
            ? "no_readable_requirement"
            : ambiguous
              ? "conflicting_requirement_indices"
              : null,
        };
        s.mem(256);
        resolved.set(id, answer);
      }
      if (answer.status !== "resolved")
        s.issue(
          "version_unresolved",
          "imports",
          `Symbol ${index} has no unique readable requirement for version index ${id}.`,
          loc,
        );
      return {
        ...answer,
        index: id,
        hidden: (raw & 0x8000) !== 0,
        location: loc,
      };
    } catch (cause) {
      if (!(cause instanceof TableUnavailable)) throw cause;
      s.issue(
        "version_slot_unavailable",
        "imports",
        cause.message,
        ver.record.location,
      );
      return { ...empty, status: "unknown", reason: cause.message };
    }
  };
  for (let index = 0; index < selected; index++) {
    s.limit("max_symbols", s.report.symbols.examined + 1);
    let loc: Span;
    try {
      loc = s.check(sym, index * width, width);
    } catch (cause) {
      tableIssue(s, sym, cause, "symbols");
      break;
    }
    const at = loc.offset,
      info = s.bytes[at + (s.elf.bits === 64 ? 4 : 12)]!,
      other = s.bytes[at + (s.elf.bits === 64 ? 5 : 13)]!,
      rawSection = s.u16(at + (s.elf.bits === 64 ? 6 : 14)),
      nameOffset = s.u32(at),
      value = s.elf.bits === 64 ? s.word(at + 8) : BigInt(s.u32(at + 4)),
      size = s.elf.bits === 64 ? s.word(at + 16) : BigInt(s.u32(at + 8));
    s.report.symbols.examined++;
    if (index === 0) {
      if (
        nameOffset !== 0 ||
        info !== 0 ||
        other !== 0 ||
        rawSection !== 0 ||
        value !== 0n ||
        size !== 0n
      )
        s.issue(
          "nonzero_reserved_symbol",
          "symbols",
          "The reserved dynamic symbol0 is not all zero.",
          loc,
        );
      continue;
    }
    let section = rawSection;
    if (rawSection === 0xffff) {
      try {
        if (extended === null)
          throw new TableUnavailable(
            "SHN_XINDEX has no admitted DT_SYMTAB_SHNDX table.",
          );
        section = s.u32(s.check(extended, index * 4, 4).offset);
      } catch (cause) {
        if (!(cause instanceof TableUnavailable)) throw cause;
        s.issue("symbol_section_unknown", "imports", cause.message, loc);
        continue;
      }
    }
    if (section === 0) {
      s.limit("max_imports", s.report.imports.length + 1);
      const name = s.name(BigInt(nameOffset)),
        constraint = version(index);
      s.mem(
        1024 +
          (constraint.name?.length ?? 0) * 8 +
          (constraint.file?.length ?? 0) * 8,
      );
      if (name.text === "")
        s.issue(
          "empty_import_name",
          "imports",
          "An undefined dynamic symbol has an empty name.",
          loc,
        );
      const binding = info >> 4,
        type = info & 15;
      s.report.imports.push({
        index: s.report.imports.length,
        symbol_index: index,
        location: loc,
        name,
        binding,
        binding_name:
          (
            { 0: "local", 1: "global", 2: "weak", 10: "unique" } as Record<
              number,
              string
            >
          )[binding] ?? "other",
        type,
        type_name:
          (
            {
              0: "notype",
              1: "object",
              2: "function",
              6: "tls",
              10: "ifunc",
            } as Record<number, string>
          )[type] ?? "other",
        other,
        visibility: other & 3,
        raw_section_index: rawSection,
        section_index: section,
        value_hex: h(value),
        size_hex: h(size),
        version: constraint,
      });
    }
    if ((index & 255) === 0) {
      s.active();
      yield;
    }
  }
}

/** Yield between bounded scans; no file/loader/provider side effects occur here. */
export function* readElfDependenciesSteps(
  bytes: Buffer,
  artifact: Report["artifact"],
  input: Input,
  signal?: AbortSignal,
): Generator<void, Report, void> {
  signal?.throwIfAborted();
  const framed = readElfStructure(bytes);
  if (!framed.ok)
    throw new ElfDependencyParseError(
      framed.error.kind,
      framed.error.message,
      undefined,
      undefined,
      undefined,
      { cause: framed.error },
    );
  const elf = framed.value;
  if (elf.type !== 2 && elf.type !== 3)
    throw new ElfDependencyParseError(
      "unsupported",
      "Load-time dependency inspection requires an ELF ET_EXEC or ET_DYN declaration.",
    );
  const s = new State(bytes, elf, input, artifact, signal);
  for (let index = 0; index < elf.sectionCount; index++) {
    const sec = elf.section(index);
    if (RELEVANT.has(sec.type) || (sec.flags & 0x800n) !== 0n) {
      s.mem(512);
      s.sections.push({ ...sec, index });
      s.report.section_declarations.push({
        index,
        type: sec.type,
        address_hex: h(sec.address),
        offset_hex: h(sec.offset),
        bytes_hex: h(sec.size),
        flags_hex: h(sec.flags),
        entry_size_hex: h(sec.entrySize),
        link: sec.link,
        info: sec.info,
      });
    }
    if ((index & 255) === 0) {
      s.active();
      yield;
    }
  }
  let dynamic: { index: number; location: Span } | null = null;
  for (let index = 0; index < elf.programCount; index++) {
    const p = elf.program(index);
    if (p.type === 1) {
      s.mem(256);
      if (
        p.size > p.memorySize ||
        p.virtualAddress + p.memorySize > 1n << BigInt(elf.bits)
      ) {
        s.issue(
          "invalid_load_extent",
          "mapping",
          `PT_LOAD ${index} has an invalid memory/file extent.`,
        );
        continue;
      }
      elf.range(p.offset, p.size, "PT_LOAD");
      s.loads.push(p);
    } else if (p.type === 2) {
      if (dynamic !== null)
        throw new ElfDependencyParseError(
          "unsupported",
          "Multiple PT_DYNAMIC declarations require separately qualified loader selection.",
        );
      dynamic = { index, location: elf.range(p.offset, p.size, "PT_DYNAMIC") };
    } else if (p.type === 3) {
      s.mem(512);
      const loc = elf.range(p.offset, p.size, "PT_INTERP"),
        body = bytes.subarray(loc.offset, loc.offset + loc.bytes),
        end = body.indexOf(0),
        n = end < 0 ? body.length : end;
      s.mem(n * 10);
      const name = {
        offset_hex: "0x0",
        text: end < 0 ? null : body.subarray(0, n).toString("latin1"),
        bytes_hex: body.subarray(0, n).toString("hex"),
        encoding: "latin1" as const,
        location: { offset: loc.offset, bytes: n + (end < 0 ? 0 : 1) },
        reason: end < 0 ? "unterminated_interpreter" : null,
      };
      s.report.interpreters.push({ program_index: index, location: loc, name });
      if (end <= 0)
        s.issue(
          "interpreter_unreadable",
          "names",
          "PT_INTERP is empty or unterminated.",
          loc,
        );
    }
    if ((index & 255) === 0) {
      s.active();
      yield;
    }
  }
  if (s.report.interpreters.length > 1)
    s.issue(
      "multiple_interpreters",
      "dynamic",
      "Multiple PT_INTERP declarations do not select one loader.",
    );
  if (dynamic === null) return s.finish();
  const r = s.report;
  r.dynamic = {
    status: "present",
    program_index: dynamic.index,
    location: dynamic.location,
    terminated: false,
    entries: [],
  };
  const stride = elf.bits === 64 ? 16 : 8,
    wordBytes = elf.bits / 8;
  try {
    for (
      let relative = 0;
      relative + stride <= dynamic.location.bytes;
      relative += stride
    ) {
      s.limit("max_dynamic_entries", r.dynamic.entries.length + 1);
      s.mem(512);
      const at = dynamic.location.offset + relative;
      if (
        s.sections.some(
          (sec) =>
            sec.type !== 8 &&
            (sec.flags & 0x800n) !== 0n &&
            BigInt(at) < sec.offset + sec.size &&
            sec.offset < BigInt(at + stride),
        )
      )
        throw new TableUnavailable(
          "PT_DYNAMIC aliases encoded SHF_COMPRESSED section bytes.",
        );
      const tag = s.word(at),
        value = s.word(at + wordBytes),
        index = r.dynamic.entries.length,
        location = { offset: at, bytes: stride };
      r.dynamic.entries.push({
        index,
        location,
        tag_hex: h(tag),
        tag_signed_decimal: BigInt.asIntN(elf.bits, tag).toString(),
        tag_name:
          tag <= BigInt(Number.MAX_SAFE_INTEGER)
            ? (TAGS[Number(tag)] ?? null)
            : null,
        value_hex: h(value),
      });
      const row = { index, tag, value, location };
      s.entries.push(row);
      const all = s.byTag.get(tag) ?? [];
      all.push(row);
      s.byTag.set(tag, all);
      if (tag === 0n) {
        r.dynamic.terminated = true;
        break;
      }
      if ((index & 255) === 0) {
        s.active();
        yield;
      }
    }
  } catch (cause) {
    if (!(cause instanceof TableUnavailable)) throw cause;
    s.issue("dynamic_unreadable", "dynamic", cause.message, dynamic.location);
  }
  if (!r.dynamic.terminated)
    s.issue(
      "dynamic_unterminated",
      "dynamic",
      "PT_DYNAMIC has no inspected complete DT_NULL terminator.",
      dynamic.location,
    );
  for (const tag of UNIQUE)
    if (s.values(tag).length > 1)
      s.issue(
        "duplicate_dynamic_tag",
        "dynamic",
        `${TAGS[tag]} is declared more than once; conflicting values select no table.`,
        s.values(tag)[0]!.location,
      );
  const strings = s.table("strings", 5, 0, 3),
    size = s.one(10);
  if (strings !== null) {
    if (size !== null)
      for (const index of strings.record.section_indices) {
        const section = s.sections.find((sec) => sec.index === index)!;
        if (section.size !== size.value)
          s.issue(
            "string_size_disagreement",
            "names",
            "DT_STRSZ and a matching string section disagree; only their admitted common bytes can be decoded.",
            strings.record.location,
          );
      }
    if (size === null || size.value > BigInt(strings.bytes)) {
      s.issue(
        "string_size_unavailable",
        "names",
        "DT_STRSZ is absent, ambiguous or exceeds the admitted mapped string bytes.",
        strings.record.location,
      );
      strings.record.status = "unavailable";
      strings.record.reason = "string_size_unavailable";
    } else {
      strings.bytes = Number(size.value);
      strings.record.location = {
        offset: strings.offset,
        bytes: strings.bytes,
      };
      try {
        s.check(strings, 0, strings.bytes);
        s.dynstr = strings;
      } catch (cause) {
        tableIssue(s, strings, cause, "names");
        strings.record.status = "unavailable";
        strings.record.reason =
          cause instanceof Error ? cause.message : "unavailable";
      }
    }
  }
  yield* namesAndFlags(s);
  const requirements = yield* versions(s);
  maxima(s);
  yield* imports(s, requirements);
  s.active();
  return s.finish();
}
