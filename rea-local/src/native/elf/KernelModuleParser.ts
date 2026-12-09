import { readElfStructure } from "../../domain/elfStructure.js";
import type { ElfStructure } from "../../domain/elfStructure.js";
import { createHash } from "node:crypto";
import { kernelCompressionCodecAt } from "./KernelCompressionCodec.js";
import { elfObjectTypeName } from "../../domain/native/elfNotes.js";
import {
  KERNEL_MODULE_VERSION_ENTRY_BYTES,
  kernelModuleModinfoLimit,
  MODULE_SIGNATURE_INFO_BYTES,
  MODULE_SIGNATURE_MAGIC,
  MODULE_SIGNATURE_PKCS7_ID_TYPE,
  type KernelModule,
  type InspectKernelModuleInput,
} from "../../domain/native/kernelModule.js";
const sha256Hex = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

interface ElfSection {
  readonly index: number;
  readonly name: string | null;
  readonly nameLocation: { offset: number; bytes: number } | null;
  readonly type: number;
  readonly compressed: boolean;
  readonly flags: bigint;
  readonly declared_range: { offset: bigint; size: bigint };
}
export class KernelModuleParseError extends Error {
  constructor(
    readonly limit: "max_entries" | "max_sections" | "max_decoded_bytes",
    readonly maximum: number,
    readonly required: number,
  ) {
    super(
      `Kernel module inspection exceeds ${limit} (${maximum}); at least ${required} required.`,
    );
    this.name = "KernelModuleParseError";
  }
}
class Accounting {
  used = 0;
  constructor(
    readonly input: InspectKernelModuleInput,
    readonly signal?: AbortSignal,
  ) {}
  active(): void {
    this.signal?.throwIfAborted();
  }
  charge(n: number): void {
    this.active();
    const required = this.used + n;
    if (
      !Number.isSafeInteger(required) ||
      required > this.input.max_decoded_bytes
    )
      throw new KernelModuleParseError(
        "max_decoded_bytes",
        this.input.max_decoded_bytes,
        required,
      );
    this.used = required;
  }
  text(b: Buffer): string {
    this.charge(b.length * 8);
    return b.toString("latin1");
  }
}
type Report = KernelModule;
type Limitations = string[];

const MAGIC = Buffer.from(MODULE_SIGNATURE_MAGIC, "latin1");
const MODULE_CODECS = ["gzip", "xz", "zstd"] as const;

const exceeds = (examined: number, maxEntries: number): void => {
  if (examined > maxEntries)
    throw new KernelModuleParseError("max_entries", maxEntries, examined);
};

const fits = (offset: bigint, size: bigint, fileLength: number): boolean =>
  offset >= 0n &&
  size >= 0n &&
  offset <= BigInt(fileLength) &&
  size <= BigInt(fileLength) - offset;

const locationOf = (
  section: ElfSection,
): { offset: number; bytes: number } | null => {
  if (
    !fits(
      section.declared_range.offset,
      section.declared_range.size,
      Number.MAX_SAFE_INTEGER,
    )
  )
    return null;
  return {
    offset: Number(section.declared_range.offset),
    bytes: Number(section.declared_range.size),
  };
};

const inFile = (section: ElfSection, fileLength: number): boolean =>
  fits(section.declared_range.offset, section.declared_range.size, fileLength);

const rawHex = (bytes: Buffer, accounting: Accounting): string | null => {
  if (bytes.length > accounting.input.max_raw_bytes) return null;
  accounting.charge(bytes.length * 8);
  return bytes.toString("hex");
};

const compressionCodec = (bytes: Buffer): Report["compression"] => {
  const codec = kernelCompressionCodecAt(bytes, 0, MODULE_CODECS);
  return codec === null ? null : { codec, status: "unsupported" };
};

const baseLimitations = (): Limitations => [
  "This workflow does not execute the module, resolve imported symbols, or validate an appended signature.",
  "struct module in .gnu.linkonce.this_module is kernel-version specific and is not decoded.",
  "__ksymtab entry layout is kernel-version specific and is not decoded.",
  "Only classic __versions records are decoded. Their absence does not establish the absence of CONFIG_EXTENDED_MODVERSIONS metadata in __version_ext_names and __version_ext_crcs.",
  "Metadata strings use a byte-preserving Latin1 projection; their original text encoding is unobserved.",
];

const headerFacts = (
  image: ElfStructure,
): Pick<Report, "format" | "byte_order" | "machine" | "type" | "type_name"> => {
  const { type } = image;
  return {
    format: image.bits === 64 ? "elf64" : "elf32",
    byte_order: image.little ? ("little" as const) : ("big" as const),
    machine: image.machine,
    type,
    type_name: elfObjectTypeName(type),
  };
};

const unsupportedCompression = (
  artifact: Report["artifact"],
  compression: NonNullable<Report["compression"]>,
): Report => ({
  artifact,
  format: null,
  byte_order: null,
  machine: null,
  type: null,
  type_name: null,
  applicability: "unsupported",
  compression,
  next_probe: {
    operation: "external_decompression",
    rationale: `Decompress this ${compression.codec} container with an external ${compression.codec} utility into a separate file, then call inspect_kernel_module on the decompressed file. REA does not decode ${compression.codec} containers.`,
  },
  modinfo: null,
  versions: null,
  this_module: null,
  ksymtab: null,
  init_text: null,
  exit_text: null,
  signature: null,
  profile: "linux-classic-module-metadata",
  section_declarations: [],
  issues: ["Compressed container was not decoded; its payload is unqualified."],
  coverage: {
    status: "unsupported",
    examined_entries: 0,
    examined_sections: 0,
    decoded_bytes_charged: 0,
  },
  limitations: [
    ...baseLimitations(),
    "gzip, xz, and zstd kernel-module containers are not decoded. The existing ELF section decoder does not cover these whole-file codecs.",
    "A compressed container is not proof the payload is a kernel module.",
  ],
});

const notApplicable = (
  artifact: Report["artifact"],
  facts: ReturnType<typeof headerFacts>,
): Report => ({
  artifact,
  ...facts,
  applicability: "not_applicable",
  compression: null,
  next_probe: null,
  modinfo: null,
  versions: null,
  this_module: null,
  ksymtab: null,
  init_text: null,
  exit_text: null,
  signature: null,
  profile: "linux-classic-module-metadata",
  section_declarations: [],
  issues: [],
  coverage: {
    status: "not_applicable",
    examined_entries: 0,
    examined_sections: 0,
    decoded_bytes_charged: 0,
  },
  limitations: [
    ...baseLimitations(),
    "Kernel module metadata is defined for ET_REL objects. This ELF type is not applicable, so .modinfo, __versions, and the signature trailer were not examined.",
  ],
});

interface SectionUse {
  readonly namesComplete: boolean;
  readonly limitations: Limitations;
}

function* parseModinfo(
  bytes: Buffer,
  section: ElfSection | undefined,
  use: SectionUse,
  examined: { count: number },
  input: InspectKernelModuleInput,
  accounting: Accounting,
): Generator<void, NonNullable<Report["modinfo"]>> {
  if (section === undefined)
    return {
      status: use.namesComplete ? "absent" : "unknown",
      location: null,
      sha256: null,
      entries: [],
      reason: null,
    };
  const location = locationOf(section);
  if (section.type === 8 || location === null || !inFile(section, bytes.length))
    return {
      status: "malformed",
      location: null,
      sha256: null,
      entries: [],
      reason: "modinfo_section_not_file_backed",
    };
  const stored = bytes.subarray(
    location.offset,
    location.offset + location.bytes,
  );
  if (section.compressed)
    return {
      status: "unsupported",
      location,
      sha256: sha256Hex(stored),
      entries: [],
      reason: "modinfo_section_compressed",
    };
  const entries: NonNullable<Report["modinfo"]>["entries"] = [];
  let largestKeyBytes = 0;
  let largestValueBytes = 0;
  let at = 0;
  while (at < stored.length) {
    if (at % 4096 === 0) {
      yield;
      accounting.active();
    }
    if (stored[at] === 0) {
      at += 1;
      continue;
    }
    const end = stored.indexOf(0, at);
    const terminated = end >= 0;
    const stop = terminated ? end : stored.length;
    const record = stored.subarray(at, stop);
    const raw = stored.subarray(at, terminated ? end + 1 : stored.length);
    yield;
    accounting.active();
    examined.count += 1;
    accounting.charge(1024);
    exceeds(examined.count, input.max_entries);
    const separator = record.indexOf(0x3d);
    let key: string | null = null;
    let value: string | null = null;
    const omittedFields: Array<"key" | "value"> = [];
    let reason: NonNullable<Report["modinfo"]>["entries"][number]["reason"] =
      terminated ? null : "unterminated_modinfo_entry";
    if (separator < 0) reason ??= "modinfo_missing_separator";
    else {
      const keyBytes = record.subarray(0, separator);
      const valueBytes = record.subarray(separator + 1);
      largestKeyBytes = Math.max(largestKeyBytes, keyBytes.length);
      largestValueBytes = Math.max(largestValueBytes, valueBytes.length);
      if (keyBytes.length === 0) reason ??= "modinfo_empty_key";
      if (keyBytes.length > input.max_modinfo_key_bytes)
        omittedFields.push("key");
      if (valueBytes.length > input.max_modinfo_value_bytes)
        omittedFields.push("value");
      if (keyBytes.length > 0 && keyBytes.length <= input.max_modinfo_key_bytes)
        key = accounting.text(keyBytes);
      if (valueBytes.length <= input.max_modinfo_value_bytes)
        value = accounting.text(valueBytes);
    }
    entries.push({
      index: entries.length,
      location: {
        offset: location.offset + at,
        bytes: raw.length,
      },
      key,
      value,
      raw_sha256: sha256Hex(raw),
      raw_hex: rawHex(raw, accounting),
      status: reason === null ? "observed" : "malformed",
      reason,
      omitted_fields: omittedFields,
    });
    if (!terminated) break;
    at = end + 1;
  }
  const omissionLimits: ReturnType<typeof kernelModuleModinfoLimit>[] = [];
  for (const [field, selected, required] of [
    ["key", input.max_modinfo_key_bytes, largestKeyBytes],
    ["value", input.max_modinfo_value_bytes, largestValueBytes],
  ] as const) {
    if (required > selected) {
      omissionLimits.push(kernelModuleModinfoLimit(field, selected));
      use.limitations.push(
        `.modinfo ${field} text exceeds max_modinfo_${field}_bytes=${String(selected)} bytes. Omitted fields keep their source range and digest; omission does not establish malformed syntax. Retry inspect_kernel_module with max_modinfo_${field}_bytes at least ${String(required)}; modinfo.omission_limits records the control. Applies on the next call without a REA restart; input, entry and raw-hex budgets do not change.`,
      );
    }
  }
  return {
    status: "present",
    location,
    sha256: sha256Hex(stored),
    entries,
    reason: null,
    ...(omissionLimits.length === 0 ? {} : { omission_limits: omissionLimits }),
  };
}

function* parseVersions(
  bytes: Buffer,
  section: ElfSection | undefined,
  bits: 32 | 64,
  little: boolean,
  use: SectionUse,
  examined: { count: number },
  maxEntries: number,
  accounting: Accounting,
): Generator<void, NonNullable<Report["versions"]>> {
  const layout =
    bits === 64 ? "elf64_unsigned_long_name56" : "elf32_unsigned_long_name60";
  const entryBytes = KERNEL_MODULE_VERSION_ENTRY_BYTES;
  if (section === undefined)
    return {
      status: use.namesComplete ? "absent" : "unknown",
      layout,
      entry_bytes: entryBytes,
      location: null,
      sha256: null,
      entries: [],
      reason: null,
    };
  const location = locationOf(section);
  if (section.type === 8 || location === null || !inFile(section, bytes.length))
    return {
      status: "malformed",
      layout,
      entry_bytes: entryBytes,
      location: null,
      sha256: null,
      entries: [],
      reason: "versions_section_not_file_backed",
    };
  const stored = bytes.subarray(
    location.offset,
    location.offset + location.bytes,
  );
  if (section.compressed)
    return {
      status: "unsupported",
      layout,
      entry_bytes: entryBytes,
      location,
      sha256: sha256Hex(stored),
      entries: [],
      reason: "versions_section_compressed",
    };
  if (stored.length % entryBytes !== 0)
    return {
      status: "malformed",
      layout,
      entry_bytes: entryBytes,
      location,
      sha256: sha256Hex(stored),
      entries: [],
      reason: "versions_size_not_multiple",
    };
  const nameBytes = bits === 64 ? 56 : 60;
  const crcBytes = bits === 64 ? 8 : 4;
  const count = stored.length / entryBytes;
  exceeds(examined.count + count, maxEntries);
  const entries: NonNullable<Report["versions"]>["entries"] = [];
  for (let index = 0; index < count; index += 1) {
    yield;
    accounting.charge(1024);
    const start = index * entryBytes;
    const record = stored.subarray(start, start + entryBytes);
    const crc =
      bits === 64
        ? little
          ? record.readBigUInt64LE(0)
          : record.readBigUInt64BE(0)
        : BigInt(little ? record.readUInt32LE(0) : record.readUInt32BE(0));
    const nameField = record.subarray(crcBytes, crcBytes + nameBytes);
    const end = nameField.indexOf(0);
    entries.push({
      index,
      location: { offset: location.offset + start, bytes: entryBytes },
      crc_hex: crc.toString(16).padStart(crcBytes * 2, "0"),
      name: end < 0 ? null : accounting.text(nameField.subarray(0, end)),
      status: end < 0 ? "malformed" : "observed",
      reason: end < 0 ? "version_name_unterminated" : null,
    });
  }
  examined.count += count;
  return {
    status: "present",
    layout,
    entry_bytes: entryBytes,
    location,
    sha256: sha256Hex(stored),
    entries,
    reason: null,
  };
}

const presence = (
  section: ElfSection | undefined,
  namesComplete: boolean,
  fileLength: number,
): {
  readonly status: "present" | "absent" | "unknown" | "unsupported";
  readonly location: { offset: number; bytes: number } | null;
} => {
  if (section === undefined)
    return { status: namesComplete ? "absent" : "unknown", location: null };
  if (section.type === 8 || !inFile(section, fileLength))
    return { status: "present", location: null };
  const location = locationOf(section);
  if (section.compressed) return { status: "unsupported", location };
  return { status: "present", location };
};

const sized = (
  bytes: Buffer,
  section: ElfSection | undefined,
  namesComplete: boolean,
  limitations: Limitations,
  label: string,
): NonNullable<Report["init_text"]> => {
  if (section === undefined)
    return {
      status: namesComplete ? "absent" : "unknown",
      location: null,
      bytes: null,
      compressed: null,
    };
  if (!inFile(section, bytes.length) || section.type === 8) {
    limitations.push(
      `${label} is declared but not file-backed, so its size is unknown.`,
    );
    return {
      status: "present",
      location: null,
      bytes: null,
      compressed: null,
    };
  }
  const location = locationOf(section);
  if (section.compressed)
    limitations.push(
      `${label} is stored compressed. The reported size is the file-backed storage size; the decoded size is unknown.`,
    );
  return {
    status: "present",
    location,
    bytes: location?.bytes ?? null,
    compressed: section.compressed,
  };
};

const parseSignature = (bytes: Buffer): Report["signature"] => {
  if (
    bytes.length < MAGIC.length ||
    !bytes.subarray(bytes.length - MAGIC.length).equals(MAGIC)
  )
    return {
      status: "absent",
      magic: null,
      info: null,
      pkcs7: null,
      reason: null,
    };
  const magic = {
    offset: bytes.length - MAGIC.length,
    bytes: MAGIC.length,
  };
  if (magic.offset < MODULE_SIGNATURE_INFO_BYTES)
    return {
      status: "malformed",
      magic,
      info: null,
      pkcs7: null,
      reason: "signature_trailer_truncated",
    };
  const infoOffset = magic.offset - MODULE_SIGNATURE_INFO_BYTES;
  const info = {
    location: { offset: infoOffset, bytes: MODULE_SIGNATURE_INFO_BYTES },
    algo: bytes[infoOffset] ?? 0,
    hash: bytes[infoOffset + 1] ?? 0,
    id_type: bytes[infoOffset + 2] ?? 0,
    signer_len: bytes[infoOffset + 3] ?? 0,
    key_id_len: bytes[infoOffset + 4] ?? 0,
    pad: [
      bytes[infoOffset + 5] ?? 0,
      bytes[infoOffset + 6] ?? 0,
      bytes[infoOffset + 7] ?? 0,
    ] as [number, number, number],
    sig_len: bytes.readUInt32BE(infoOffset + 8),
  };
  if (info.sig_len >= infoOffset)
    return {
      status: "malformed",
      magic,
      info,
      pkcs7: null,
      reason: "signature_length_inconsistent",
    };
  if (info.id_type !== MODULE_SIGNATURE_PKCS7_ID_TYPE)
    return {
      status: "unsupported",
      magic,
      info,
      pkcs7: null,
      reason: "signature_id_type_not_pkcs7",
    };
  const parametersNonzero =
    info.algo !== 0 ||
    info.hash !== 0 ||
    info.signer_len !== 0 ||
    info.key_id_len !== 0 ||
    info.pad.some((value) => value !== 0);
  if (parametersNonzero)
    return {
      status: "malformed",
      magic,
      info,
      pkcs7: null,
      reason: "signature_parameters_nonzero",
    };
  const pkcs7 = bytes.subarray(infoOffset - info.sig_len, infoOffset);
  return {
    status: "present",
    magic,
    info,
    pkcs7: {
      location: { offset: infoOffset - info.sig_len, bytes: info.sig_len },
      sha256: sha256Hex(pkcs7),
    },
    reason: null,
  };
};

const signatureLimitation = (signature: Report["signature"]): string => {
  if (signature?.status === "absent")
    return "No '~Module signature appended~' trailer was present. That is not proof the module is unsigned in another container.";
  if (signature?.status === "present")
    return "PKCS#7 bytes are identified by the module_signature trailer and hashed. Certificate chain, signer, and digest coverage are unobserved.";
  return "The appended signature trailer was not accepted as an unvalidated PKCS#7 range.";
};

/** Decode kernel-module metadata from one in-memory ET_REL image. */
export function* readKernelModuleSteps(
  bytes: Buffer,
  artifact: Report["artifact"],
  input: InspectKernelModuleInput,
  signal?: AbortSignal,
): Generator<void, Report> {
  const accounting = new Accounting(input, signal);
  accounting.active();
  accounting.charge(4096 + artifact.path.length * 8);
  const compression = compressionCodec(bytes);
  if (compression !== null) {
    const report = unsupportedCompression(artifact, compression);
    report.coverage.decoded_bytes_charged = accounting.used;
    return report;
  }
  const framed = readElfStructure(bytes);
  if (!framed.ok) throw framed.error;
  const image = framed.value;
  const facts = headerFacts(image);
  if (facts.type !== 1) {
    const report = notApplicable(artifact, facts);
    report.coverage.decoded_bytes_charged = accounting.used;
    return report;
  }
  if (image.sectionCount > input.max_sections)
    throw new KernelModuleParseError(
      "max_sections",
      input.max_sections,
      image.sectionCount,
    );
  const sections: ElfSection[] = [];
  const limitations = baseLimitations();
  const issues: string[] = [];
  let names: { offset: number; bytes: number } | undefined;
  if (image.sectionNameIndex !== 0) {
    const table = image.section(image.sectionNameIndex);
    if (table.type !== 3 || (table.flags & 0x800n) !== 0n)
      issues.push("Section names table is not an uncompressed SHT_STRTAB.");
    else if (fits(table.offset, table.size, bytes.length))
      names = { offset: Number(table.offset), bytes: Number(table.size) };
    else issues.push("Section names table is not file-backed.");
  } else if (image.sectionCount > 0)
    issues.push("No section names table is declared.");
  let namesComplete = issues.length === 0;
  for (let index = 0; index < image.sectionCount; index++) {
    yield;
    accounting.charge(512);
    const sh = image.section(index);
    let name: string | null = null,
      nameLocation: { offset: number; bytes: number } | null = null;
    if (names !== undefined && sh.nameOffset < names.bytes) {
      const at = names.offset + sh.nameOffset;
      const end = bytes.subarray(0, names.offset + names.bytes).indexOf(0, at);
      if (end >= 0) {
        nameLocation = { offset: at, bytes: end - at + 1 };
        name = accounting.text(bytes.subarray(at, end));
      }
    }
    if (name === null) namesComplete = false;
    sections.push({
      index,
      name,
      nameLocation,
      type: sh.type,
      compressed: (sh.flags & 0x800n) !== 0n,
      flags: sh.flags,
      declared_range: { offset: sh.offset, size: sh.size },
    });
  }
  const relevant = (name: string | null) =>
    name !== null &&
    ([
      ".modinfo",
      "__versions",
      ".gnu.linkonce.this_module",
      ".init.text",
      ".exit.text",
    ].includes(name) ||
      name.startsWith("__ksymtab") ||
      name.startsWith("__version_ext_"));
  const declarations: Report["section_declarations"] = [];
  for (const section of sections) {
    if (!relevant(section.name)) continue;
    yield;
    accounting.charge(1024 + (section.name?.length ?? 0) * 16);
    const location =
      section.type === 8 || !inFile(section, bytes.length)
        ? null
        : locationOf(section);
    declarations.push({
      index: section.index,
      name: section.name,
      name_location: section.nameLocation,
      type: section.type,
      flags_hex: section.flags.toString(16).padStart(16, "0"),
      declared_offset: section.declared_range.offset.toString(),
      declared_bytes: section.declared_range.size.toString(),
      location,
      sha256:
        location === null
          ? null
          : sha256Hex(
              bytes.subarray(location.offset, location.offset + location.bytes),
            ),
      compressed: section.compressed,
    });
    if (section.name?.startsWith("__version_ext_") === true)
      issues.push(
        `Extended version metadata ${section.name} is declared but not decoded by the classic profile.`,
      );
  }
  const use = { namesComplete, limitations };
  const examined = { count: 0 };
  let duplicateSections = false;
  const byName = new Map<string | null, ElfSection[]>();
  for (const section of sections) {
    const same = byName.get(section.name) ?? [];
    same.push(section);
    byName.set(section.name, same);
  }
  const firstNamedSection = (name: string): ElfSection | undefined => {
    if ((byName.get(name)?.length ?? 0) > 1) {
      duplicateSections = true;
      limitations.push(
        `Multiple ${name} sections are declared; the first is examined.`,
      );
    }
    return byName.get(name)?.[0];
  };
  const modinfo = yield* parseModinfo(
    bytes,
    firstNamedSection(".modinfo"),
    use,
    examined,
    input,
    accounting,
  );
  const versions = yield* parseVersions(
    bytes,
    firstNamedSection("__versions"),
    image.bits,
    image.little,
    use,
    examined,
    input.max_entries,
    accounting,
  );
  const modulePresence = presence(
    firstNamedSection(".gnu.linkonce.this_module"),
    namesComplete,
    bytes.length,
  );
  const ksymtabNamed = sections.filter(
    (section) => section.name?.startsWith("__ksymtab") === true,
  );
  const ksymtabSections = ksymtabNamed.filter(
    (section) => section.type !== 8 && inFile(section, bytes.length),
  );
  const unbacked = ksymtabNamed.length - ksymtabSections.length;
  if (unbacked > 0)
    limitations.push(
      `${String(unbacked)} __ksymtab* section(s) are declared but not file-backed, so their ranges are unknown.`,
    );
  exceeds(examined.count + ksymtabSections.length, input.max_entries);
  accounting.charge(ksymtabSections.length * 1024);
  const ksymtab = ksymtabSections.flatMap((section) => {
    const location = locationOf(section);
    if (section.name === null || location === null) return [];

    return [
      {
        name: section.name,
        location,
        compressed: section.compressed,
        reason: null,
      },
    ];
  });
  // Each listed section repeats its name, so the list shares the entry budget.
  examined.count += ksymtab.length;
  exceeds(examined.count, input.max_entries);
  if (!namesComplete)
    limitations.push(
      "Section names are incomplete, so a missing .modinfo, __versions, this_module, __ksymtab, .init.text, or .exit.text section is unknown rather than absent.",
    );
  const signature = parseSignature(bytes);
  if (modinfo?.status === "absent")
    limitations.push("No .modinfo section was declared.");
  if (versions?.status === "absent")
    limitations.push("No __versions section was declared.");
  limitations.push(signatureLimitation(signature));
  const initText = sized(
    bytes,
    firstNamedSection(".init.text"),
    namesComplete,
    limitations,
    ".init.text",
  );
  const exitText = sized(
    bytes,
    firstNamedSection(".exit.text"),
    namesComplete,
    limitations,
    ".exit.text",
  );
  const sectionIncomplete = (
    section: NonNullable<Report["modinfo"]> | NonNullable<Report["versions"]>,
  ) =>
    (section.status !== "present" && section.status !== "absent") ||
    section.entries.some((entry) => entry.status !== "observed");
  const coveragePartial =
    issues.length > 0 ||
    !namesComplete ||
    duplicateSections ||
    unbacked > 0 ||
    ksymtab.some((section) => section.reason !== null) ||
    sectionIncomplete(modinfo) ||
    modinfo.entries.some((entry) => entry.omitted_fields.length > 0) ||
    sectionIncomplete(versions) ||
    modulePresence.status === "unsupported" ||
    (modulePresence.status === "present" && modulePresence.location === null) ||
    (initText?.status === "present" && initText.bytes === null) ||
    (exitText?.status === "present" && exitText.bytes === null) ||
    signature?.status === "malformed" ||
    signature?.status === "unsupported";
  return {
    artifact,
    ...facts,
    applicability: "applicable",
    compression: null,
    next_probe: null,
    modinfo,
    versions,
    this_module: {
      status: modulePresence.status,
      location: modulePresence.location,
      layout: "unknown",
    },
    ksymtab: {
      status: namesComplete ? "observed" : "unknown",
      sections: ksymtab,
    },
    init_text: initText,
    exit_text: exitText,
    signature,
    profile: "linux-classic-module-metadata",
    section_declarations: declarations,
    issues,
    coverage: {
      examined_sections: image.sectionCount,
      decoded_bytes_charged: accounting.used,
      status: coveragePartial ? "partial" : "complete",
      examined_entries: examined.count,
    },
    limitations,
  };
}
