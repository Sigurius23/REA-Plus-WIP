import { createHash } from "node:crypto";
import {
  readElfStructure,
  ElfStructureError,
  type ElfStructure,
} from "../../domain/elfStructure.js";
import type {
  ElfNotes,
  InspectElfNotesInput,
} from "../../domain/native/elfNotes.js";
import {
  androidNoteTypeName,
  coreNoteTypeName,
  elfObjectTypeName,
  gnuNoteTypeName,
} from "../../domain/native/elfNotes.js";
import { err, ok, type Result } from "../../domain/result.js";

/** Expected source, qualification or caller-budget refusal. */
export class ElfNotesParseError extends Error {
  constructor(
    readonly kind: "malformed" | "unsupported" | "limit" | "cancelled",
    message: string,
    readonly limit?: "max_entries" | "max_decoded_bytes",
    readonly maximum?: number,
    readonly required?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ElfNotesParseError";
  }
}

type Entry = ElfNotes["entries"][number];
interface RawNote {
  readonly tableKind: "program" | "section";
  readonly tableIndex: number;
  readonly offset: number;
  readonly bytes: number;
  readonly namesz: number;
  readonly descsz: number;
  readonly type: number;
  readonly descriptorOffset: number;
  readonly owner: Buffer;
  readonly descriptor: Buffer;
}

class Budget {
  get used(): number {
    return this.accounting.used;
  }
  set used(value: number) {
    this.accounting.used = value;
  }
  readonly hashes = new Map<string, string>();
  readonly #decoded = new Map<
    string,
    { readonly value: unknown; readonly charge: number }
  >();
  constructor(
    readonly limit: number,
    readonly signal?: AbortSignal,
    readonly accounting = { used: 0 },
  ) {}
  active(): void {
    if (this.signal?.aborted)
      throw new ElfNotesParseError(
        "cancelled",
        "ELF note inspection cancelled.",
        undefined,
        undefined,
        undefined,
        { cause: this.signal.reason },
      );
  }
  charge(bytes: number): void {
    this.active();
    const required = this.used + bytes;
    if (!Number.isSafeInteger(required) || required > this.limit)
      throw new ElfNotesParseError(
        "limit",
        "ELF note retained representation exceeds max_decoded_bytes.",
        "max_decoded_bytes",
        this.limit,
        required,
      );
    this.used = required;
  }
  /** Bound a Latin-1 text conversion and its worst-case escaped representation. */
  text(bytes: Buffer): string {
    this.charge(bytes.length * 8);
    return bytes.toString("latin1");
  }
  /** Exact aliases reuse scans/decodes but still charge each retained occurrence. */
  decoded<T>(key: string, decode: () => T): T {
    const previous = this.#decoded.get(key);
    if (previous !== undefined) {
      this.charge(previous.charge);
      return previous.value as T;
    }
    const before = this.used;
    const value = decode();
    this.#decoded.set(key, { value, charge: this.used - before });
    return value;
  }
}

const fail = (message: string): never => {
  throw new ElfNotesParseError("malformed", message);
};
const unsupported = (message: string): never => {
  throw new ElfNotesParseError("unsupported", message);
};
const align = (value: number, alignment: number): number =>
  Math.ceil(value / alignment) * alignment;
const u32 = (bytes: Buffer, offset: number, little: boolean): number =>
  little ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset);
const i32 = (bytes: Buffer, offset: number, little: boolean): number =>
  little ? bytes.readInt32LE(offset) : bytes.readInt32BE(offset);
const word = (
  bytes: Buffer,
  offset: number,
  wide: boolean,
  little: boolean,
): bigint =>
  wide
    ? little
      ? bytes.readBigUInt64LE(offset)
      : bytes.readBigUInt64BE(offset)
    : BigInt(u32(bytes, offset, little));
const hexWord = (value: bigint): string => `0x${value.toString(16)}`;
const OS_NAMES: Readonly<Record<number, string>> = {
  0: "linux",
  1: "hurd",
  2: "solaris",
  3: "freebsd",
  4: "netbsd",
  5: "syllable",
  6: "nacl",
};
const AUX_NAMES: Readonly<Record<number, string>> = {
  0: "AT_NULL",
  1: "AT_IGNORE",
  2: "AT_EXECFD",
  3: "AT_PHDR",
  4: "AT_PHENT",
  5: "AT_PHNUM",
  6: "AT_PAGESZ",
  7: "AT_BASE",
  8: "AT_FLAGS",
  9: "AT_ENTRY",
  11: "AT_UID",
  12: "AT_EUID",
  13: "AT_GID",
  14: "AT_EGID",
  15: "AT_PLATFORM",
  16: "AT_HWCAP",
  17: "AT_CLKTCK",
  23: "AT_SECURE",
  25: "AT_RANDOM",
  26: "AT_HWCAP2",
  31: "AT_EXECFN",
  33: "AT_SYSINFO_EHDR",
};

const coreAbi = (elf: ElfStructure): ElfNotes["core_abi"] => {
  const qualified =
    elf.little && (elf.osAbi === 0 || elf.osAbi === 3) && elf.abiVersion === 0;
  const profile =
    qualified && elf.bits === 32 && elf.machine === 3
      ? "linux-i386"
      : qualified && elf.bits === 64 && elf.machine === 62
        ? "linux-x86_64"
        : null;
  return {
    profile,
    basis:
      profile === null
        ? "unqualified"
        : elf.osAbi === 3
          ? "declared-linux"
          : "assumed-linux-sysv",
  };
};

const canonicalOwner = (bytes: Buffer, name: string): boolean =>
  bytes.length === name.length + 1 &&
  bytes.equals(Buffer.from(name + "\0", "latin1"));

const decodeGnu = (
  note: RawNote,
  little: boolean,
  budget: Budget,
): Entry["gnu"] => {
  const d = note.descriptor;
  const result: NonNullable<Entry["gnu"]> = {
    build_id_hex: null,
    abi_tag: null,
    gold_version: null,
  };
  if (note.type === 3 && d.length > 0) {
    budget.charge(d.length * 6);
    result.build_id_hex = d.toString("hex");
  }
  if (note.type === 1 && d.length === 16) {
    budget.charge(128);
    const os = u32(d, 0, little);
    result.abi_tag = {
      os,
      os_name: OS_NAMES[os] ?? null,
      major: u32(d, 4, little),
      minor: u32(d, 8, little),
      subminor: u32(d, 12, little),
    };
  }
  if (note.type === 4) {
    let end = d.length;
    while (end > 0 && d[end - 1] === 0) {
      if ((end & 4095) === 0) budget.active();
      end--;
    }
    result.gold_version = budget.text(d.subarray(0, end));
  }
  return result;
};

const coreResult = (): NonNullable<Entry["core"]> => ({
  prpsinfo: null,
  file: null,
  siginfo: null,
  auxv: null,
});
const boundedCString = (bytes: Buffer, budget: Budget): string => {
  const zero = bytes.indexOf(0);
  return budget.text(zero < 0 ? bytes : bytes.subarray(0, zero));
};

const decodeCore = (
  note: RawNote,
  elf: ElfStructure,
  budget: Budget,
): Entry["core"] => {
  const d = note.descriptor,
    wide = elf.bits === 64,
    little = elf.little,
    wordSize = wide ? 8 : 4;
  const result = coreResult();
  if (note.type === 3) {
    // These are the Linux i386 and x86_64 layouts, not an ELF-class-only ABI.
    if (d.length !== (wide ? 136 : 124)) return null;
    budget.charge(256);
    result.prpsinfo = {
      state: d.readUInt8(0),
      uid: wide ? u32(d, 16, little) : d.readUInt16LE(8),
      gid: wide ? u32(d, 20, little) : d.readUInt16LE(10),
      pid: i32(d, wide ? 24 : 12, little),
      ppid: i32(d, wide ? 28 : 16, little),
      pgrp: i32(d, wide ? 32 : 20, little),
      sid: i32(d, wide ? 36 : 24, little),
      filename: boundedCString(
        d.subarray(wide ? 40 : 28, wide ? 56 : 44),
        budget,
      ),
      psargs: boundedCString(
        d.subarray(wide ? 56 : 44, wide ? 136 : 124),
        budget,
      ),
    };
    return result;
  }
  if (note.type === 0x53494749) {
    if (d.length !== 128) return null;
    budget.charge(128);
    result.siginfo = {
      signo: i32(d, 0, little),
      errno: i32(d, 4, little),
      code: i32(d, 8, little),
    };
    return result;
  }
  if (note.type === 0x46494c45) {
    if (d.length < wordSize * 2) return null;
    const countBig = word(d, 0, wide, little),
      pageSize = word(d, wordSize, wide, little);
    const needed = BigInt(wordSize * 2) + countBig * BigInt(wordSize * 3);
    if (
      countBig > 0xffffffffn ||
      pageSize === 0n ||
      pageSize > 0xffffffffn ||
      needed > BigInt(d.length)
    )
      return null;
    const count = Number(countBig),
      tableEnd = Number(needed);
    budget.charge(count * 512);
    const endings: number[] = [];
    let position = tableEnd;
    for (let i = 0; i < count; i++) {
      budget.active();
      const end = d.indexOf(0, position);
      if (end < 0) return null;
      budget.charge((end - position) * 16);
      endings.push(end);
      position = end + 1;
    }
    for (let i = position; i < d.length; i++) {
      if ((i & 4095) === 0) budget.active();
      if (d[i] !== 0) return null;
    }
    const mappings: NonNullable<
      NonNullable<Entry["core"]>["file"]
    >["mappings"] = [];
    position = tableEnd;
    for (let i = 0; i < count; i++) {
      budget.active();
      const at = wordSize * 2 + i * wordSize * 3,
        end = endings[i];
      if (end === undefined)
        return fail("Missing qualified CORE file path boundary.");
      const path = d.subarray(position, end);
      position = end + 1;
      mappings.push({
        start_address: hexWord(word(d, at, wide, little)),
        end_address: hexWord(word(d, at + wordSize, wide, little)),
        file_offset_pages: hexWord(word(d, at + wordSize * 2, wide, little)),
        path: path.toString("latin1"),
        path_hex: path.toString("hex"),
      });
    }
    result.file = { count, page_size: Number(pageSize), mappings };
    return result;
  }
  if (note.type === 6) {
    const stride = wordSize * 2;
    if (d.length < stride || d.length % stride !== 0) return null;
    let count = 0,
      terminator = -1;
    for (let offset = 0; offset < d.length; offset += stride) {
      budget.active();
      const type = word(d, offset, wide, little);
      if (type > 0xffffffffn) return null;
      if (type === 0n) {
        terminator = offset;
        break;
      }
      count++;
    }
    if (terminator < 0) return null;
    // AT_NULL's value is retained by the descriptor but not interpreted. After
    // that whole pair, nonzero trailing pairs make this layout unqualified.
    for (let i = terminator + stride; i < d.length; i++) {
      if ((i & 4095) === 0) budget.active();
      if (d[i] !== 0) return null;
    }
    budget.charge(count * 256);
    const auxv: NonNullable<NonNullable<Entry["core"]>["auxv"]> = [];
    for (let i = 0; i < count; i++) {
      budget.active();
      const type = Number(word(d, i * stride, wide, little));
      auxv.push({
        type,
        type_name: AUX_NAMES[type] ?? null,
        value: hexWord(word(d, i * stride + wordSize, wide, little)),
      });
    }
    result.auxv = auxv;
    return result;
  }
  return null;
};

const decodeAndroid = (
  note: RawNote,
  little: boolean,
  budget: Budget,
): Entry["android"] => {
  const d = note.descriptor;
  if (note.type !== 1) return null;
  if (d.length === 4) {
    budget.charge(64);
    return {
      android_api: u32(d, 0, little),
      ndk_version: null,
      ndk_build_number: null,
    };
  }
  if (d.length !== 132) return null;
  const slot = (offset: number): Buffer | null => {
    const bytes = d.subarray(offset, offset + 64),
      end = bytes.indexOf(0);
    if (
      end < 0 ||
      bytes.subarray(0, end).some((b) => b < 0x20 || b > 0x7e) ||
      bytes.subarray(end).some((b) => b !== 0)
    )
      return null;
    return bytes.subarray(0, end);
  };
  const version = slot(4),
    build = slot(68);
  if (version === null || build === null) return null;
  budget.charge(64);
  return {
    android_api: u32(d, 0, little),
    ndk_version: budget.text(version),
    ndk_build_number: budget.text(build),
  };
};

const sectionNames = (bytes: Buffer, elf: ElfStructure): Buffer | null => {
  if (elf.sectionNameIndex === 0) return null;
  const section = elf.section(elf.sectionNameIndex);
  if (section.type !== 3)
    return fail("ELF section names do not reference SHT_STRTAB.");
  if ((section.flags & 0x800n) !== 0n)
    return unsupported(
      "Compressed ELF section names need separately qualified decoding.",
    );
  const range = elf.range(
    section.offset,
    section.size,
    "ELF section-name table",
  );
  return bytes.subarray(range.offset, range.offset + range.bytes);
};

const nameAt = (
  names: Buffer | null,
  offset: number,
  budget: Budget,
  limitations: Set<string>,
): string | null => {
  if (names === null) return null;
  if (offset >= names.length) {
    limitations.add(
      "A section-name offset is outside the declared string table; that table name is unknown.",
    );
    return null;
  }
  const allowance = Math.floor((budget.limit - budget.used) / 8);
  const slice = names.subarray(
    offset,
    Math.min(names.length, offset + allowance + 1),
  );
  const end = slice.indexOf(0);
  if (end < 0) {
    if (offset + slice.length < names.length)
      budget.charge((slice.length + 1) * 8);
    limitations.add(
      "A section name is not NUL-terminated; that table name is unknown.",
    );
    return null;
  }
  return budget.text(slice.subarray(0, end));
};

/** Admit aliases once for hashing, without permitting alternate overlapping records. */
const validateRecordOwnership = (notes: readonly RawNote[]): void => {
  const ordered = [...notes].sort(
    (a, b) => a.offset - b.offset || a.bytes - b.bytes,
  );
  let previous: RawNote | undefined;
  for (const note of ordered) {
    if (
      previous !== undefined &&
      note.offset < previous.offset + previous.bytes
    ) {
      if (
        note.offset === previous.offset &&
        note.bytes === previous.bytes &&
        note.descriptorOffset === previous.descriptorOffset &&
        note.namesz === previous.namesz &&
        note.descsz === previous.descsz &&
        note.type === previous.type
      )
        continue;
      unsupported(
        "Non-identical overlapping physical ELF note records require separate interpretation; exact PT_NOTE/SHT_NOTE aliases remain supported.",
      );
    }
    previous = note;
  }
};

/** Decode complete plain PT_NOTE/SHT_NOTE declarations from one stable source. */
export const parseElfNotes = (
  bytes: Buffer,
  artifact: ElfNotes["artifact"],
  input: InspectElfNotesInput,
  signal?: AbortSignal,
  accounting?: { used: number },
): Result<ElfNotes, ElfNotesParseError> => {
  try {
    const budget = new Budget(input.max_decoded_bytes, signal, accounting);
    budget.active();
    const framed = readElfStructure(bytes);
    if (!framed.ok)
      throw new ElfNotesParseError(
        framed.error.kind,
        framed.error.message,
        undefined,
        undefined,
        undefined,
        { cause: framed.error },
      );
    // Account for report/header/coverage/qualification fields and the selected
    // artifact path, independently of whether any note table has entries.
    budget.charge(2048 + artifact.path.length * 8);
    const elf = framed.value,
      names = sectionNames(bytes, elf),
      tables: ElfNotes["tables"] = [],
      notes: RawNote[] = [],
      coreConvention = coreAbi(elf);
    const limitations = new Set([
      "PT_NOTE and SHT_NOTE are examined independently; exact physical note aliases retain separate source occurrences.",
      "This static workflow does not execute the image, validate runtime mappings or establish build-id uniqueness against package catalogs.",
      "Descriptor hex is a complete preview only for descriptors of at most64 bytes; full descriptor ranges and SHA-256 remain retained.",
      "Effective note padding uses4 bytes for declared alignment0/1/4 and8 bytes for declared alignment8; other layouts remain unqualified.",
    ]);
    const table = (
      kind: "program" | "section",
      index: number,
      sourceOffset: bigint,
      sourceSize: bigint,
      declaredAlignment: bigint,
      name: string | null,
    ) => {
      budget.charge(512);
      const range = elf.range(sourceOffset, sourceSize, "ELF note table");
      if (![0n, 1n, 4n, 8n].includes(declaredAlignment))
        unsupported(
          "ELF note alignment outside0/1/4/8 needs separate layout qualification.",
        );
      const alignment = declaredAlignment === 8n ? 8 : 4;
      tables.push({
        kind,
        index,
        name,
        location: range,
        alignment: Number(declaredAlignment),
      });
      let at = range.offset;
      const end = at + range.bytes;
      while (at + 12 <= end) {
        budget.active();
        if (notes.length >= input.max_entries)
          throw new ElfNotesParseError(
            "limit",
            "ELF note occurrences exceed max_entries.",
            "max_entries",
            input.max_entries,
            notes.length + 1,
          );
        const namesz = u32(bytes, at, elf.little),
          descsz = u32(bytes, at + 4, elf.little),
          type = u32(bytes, at + 8, elf.little);
        const descriptorRelative = align(12 + namesz, alignment),
          next = at + align(descriptorRelative + descsz, alignment);
        if (next > end || next <= at)
          fail("ELF note entry exceeds its declared table.");
        // Charge retained objects, owner display/hex and bounded descriptor hex
        // before any expansion. CORE rows and decoded strings charge separately.
        budget.charge(1024 + namesz * 16 + Math.min(descsz, 64) * 6);
        notes.push({
          tableKind: kind,
          tableIndex: index,
          offset: at,
          bytes: next - at,
          namesz,
          descsz,
          type,
          descriptorOffset: at + descriptorRelative,
          owner: bytes.subarray(at + 12, at + 12 + namesz),
          descriptor: bytes.subarray(
            at + descriptorRelative,
            at + descriptorRelative + descsz,
          ),
        });
        at = next;
      }
      for (let i = at; i < end; i++) {
        if ((i & 4095) === 0) budget.active();
        if (bytes[i] !== 0)
          fail(
            "ELF note table has nonzero trailing bytes shorter than a note header.",
          );
      }
    };
    for (let index = 0; index < elf.programCount; index++) {
      budget.active();
      const p = elf.program(index);
      if (p.type === 4)
        table("program", index, p.offset, p.size, p.alignment, null);
    }
    for (let index = 0; index < elf.sectionCount; index++) {
      budget.active();
      const s = elf.section(index);
      if (s.type !== 7) continue;
      if ((s.flags & 0x800n) !== 0n)
        unsupported(
          "Compressed SHT_NOTE data needs separately qualified decoding; encoded declarations are not absent notes.",
        );
      table(
        "section",
        index,
        s.offset,
        s.size,
        s.alignment,
        nameAt(names, s.nameOffset, budget, limitations),
      );
    }
    validateRecordOwnership(notes);
    const entries: ElfNotes["entries"] = [];
    for (const note of notes) {
      budget.active();
      const gnu = canonicalOwner(note.owner, "GNU"),
        core = canonicalOwner(note.owner, "CORE"),
        android = canonicalOwner(note.owner, "Android");
      const typedCore = core && coreConvention.profile !== null;
      if (typedCore && coreConvention.basis === "assumed-linux-sysv")
        limitations.add(
          "EI_OSABI0 declares System V, not Linux. Typed CORE fields use an explicitly assumed Linux x86 layout; original operating system and runtime process identity remain unestablished.",
        );
      if (core && !typedCore)
        limitations.add(
          "CORE descriptor layouts are qualified only for Linux OSABI0/3 ABI-version0 little-endian i386 ELF32 or x86_64 ELF64; this source remains opaque.",
        );
      const zero = note.owner.indexOf(0),
        owner = (zero < 0 ? note.owner : note.owner.subarray(0, zero)).toString(
          "latin1",
        );
      if (
        !gnu &&
        !core &&
        !android &&
        ["GNU", "CORE", "Android"].includes(owner)
      )
        limitations.add(
          "A vendor-looking owner is not its exact qualified NUL-terminated byte identity; its descriptor stays opaque.",
        );
      const key = `${note.descriptorOffset}:${note.descsz}`;
      let hash = budget.hashes.get(key);
      if (hash === undefined) {
        hash = createHash("sha256").update(note.descriptor).digest("hex");
        budget.hashes.set(key, hash);
      }
      const coreValue = typedCore
        ? budget.decoded(`core:${key}:${note.type}`, () =>
            decodeCore(note, elf, budget),
          )
        : null;
      const androidValue = android
        ? budget.decoded(`android:${key}:${note.type}`, () =>
            decodeAndroid(note, elf.little, budget),
          )
        : null;
      if (
        typedCore &&
        coreNoteTypeName(note.type) !== "unknown" &&
        coreValue === null
      )
        limitations.add(
          "A known CORE descriptor does not match the qualified complete layout; its bytes remain opaque.",
        );
      if (android && note.type === 1 && androidValue === null)
        limitations.add(
          "Android identification does not match the qualified legacy4-byte or canonical132-byte ASCII-slot layout; its descriptor stays opaque.",
        );
      if (gnu && note.type === 5)
        limitations.add(
          "GNU property descriptors remain opaque; ISA feature and mitigation behavior is not inferred.",
        );
      entries.push({
        index: entries.length,
        table_kind: note.tableKind,
        table_index: note.tableIndex,
        location: { offset: note.offset, bytes: note.bytes },
        namesz: note.namesz,
        descsz: note.descsz,
        type: note.type,
        type_name: gnu
          ? gnuNoteTypeName(note.type)
          : typedCore
            ? coreNoteTypeName(note.type)
            : android
              ? androidNoteTypeName(note.type)
              : "unknown",
        owner,
        owner_bytes_hex: note.owner.toString("hex"),
        descriptor: {
          location: { offset: note.descriptorOffset, bytes: note.descsz },
          bytes: note.descsz,
          sha256: hash,
          hex: note.descsz <= 64 ? note.descriptor.toString("hex") : null,
        },
        gnu: gnu
          ? budget.decoded(`gnu:${key}:${note.type}`, () =>
              decodeGnu(note, elf.little, budget),
            )
          : null,
        core: coreValue,
        android: androidValue,
      });
    }
    if (tables.length === 0)
      limitations.add(
        "No PT_NOTE or SHT_NOTE table was declared in the completely examined ELF headers; this does not prove notes never existed in another container or overlay.",
      );
    return ok({
      artifact,
      format: elf.bits === 32 ? "elf32" : "elf64",
      byte_order: elf.little ? "little" : "big",
      machine: elf.machine,
      type: elf.type,
      type_name: elfObjectTypeName(elf.type),
      identification: { os_abi: elf.osAbi, abi_version: elf.abiVersion },
      core_abi: coreConvention,
      tables,
      entries,
      coverage: {
        status: "complete",
        examined_tables: tables.length,
        examined_entries: entries.length,
      },
      limitations: [...limitations],
    });
  } catch (cause) {
    if (cause instanceof ElfNotesParseError) return err(cause);
    if (cause instanceof ElfStructureError)
      return err(
        new ElfNotesParseError(
          cause.kind,
          cause.message,
          undefined,
          undefined,
          undefined,
          {
            cause,
          },
        ),
      );
    throw cause;
  }
};
