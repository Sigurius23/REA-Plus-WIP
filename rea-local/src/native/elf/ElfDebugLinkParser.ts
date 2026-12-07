import { createHash } from "node:crypto";
import {
  ElfStructureError,
  readElfStructure,
  type ElfStructure,
} from "../../domain/elfStructure.js";
import type {
  ElfDebugLink,
  InspectElfDebugLinkInput,
} from "../../domain/native/elfDebugLink.js";
import { elfObjectTypeName } from "../../domain/native/elfNotes.js";
import { err, ok, type Result } from "../../domain/result.js";
import { ElfNotesParseError, parseElfNotes } from "./ElfNoteParser.js";

type Report = ElfDebugLink;
type BuildId = Report["build_id"];
type Verification = NonNullable<Report["verification"]>;
type SectionName = Report["sections"][number]["name"];
type Accounting = { used: number };
type Artifact = Report["artifact"];
type Range = NonNullable<Report["debuglink"]["location"]>;

const LINK_NAMES = [
  ".gnu_debuglink",
  ".gnu_debugaltlink",
  ".gnu_debugdata",
] as const;
const LIMITATIONS = [
  "This workflow observes serialized ELF declarations and conditional identity checks; matching CRC/build-id values do not prove semantic equivalence, authenticity or usable debug information.",
  "Lookup paths are untrusted conventional GNU strings only. They are never opened, searched, normalized through the filesystem or fetched from the network.",
  "Names are byte-preserving Latin1 projections; their original character encoding is unknown. Malformed declarations retain their named section ranges and hashes when file-backed.",
  "The .gnu_debugdata payload is not decompressed or validated as an XZ stream. Only its stored range, hash and six-byte magic are inspected.",
  "Build-id absence requires complete qualified note framing. Exact PT/SHT aliases remain separate source occurrences. Empty, conflicting or unqualified declarations do not select an identity.",
  "The shared note parser also accounts for unrelated qualified note fields, including CORE fields, under max_decoded_bytes; this workflow does not claim their contents as debug-link facts.",
  "Candidate debug_info and symtab report named section-declaration presence only; content, section type, usability and DWARF/symbol validity are not checked.",
  "Candidate verification uses this image's GNU build-id and valid .gnu_debuglink CRC, not the .gnu_debugaltlink build-id. An unavailable check is never a match.",
];

/** Charge expanded fields before conversion; accounting is shared with note decoding. */
class Budget {
  constructor(
    readonly maximum: number,
    readonly signal: AbortSignal | undefined,
    readonly accounting: Accounting,
  ) {}
  active(): void {
    if (this.signal?.aborted)
      throw new ElfNotesParseError(
        "cancelled",
        "ELF debug-link inspection cancelled.",
        undefined,
        undefined,
        undefined,
        { cause: this.signal.reason },
      );
  }
  charge(bytes: number): void {
    this.active();
    const required = this.accounting.used + bytes;
    if (!Number.isSafeInteger(required) || required > this.maximum)
      throw new ElfNotesParseError(
        "limit",
        "ELF debug-link expanded representation exceeds max_decoded_bytes.",
        "max_decoded_bytes",
        this.maximum,
        required,
      );
    this.accounting.used = required;
  }
  text(bytes: Buffer): string {
    this.charge(bytes.length * 8);
    return bytes.toString("latin1");
  }
  filename(bytes: Buffer): NonNullable<Report["debuglink"]["filename"]> {
    this.charge(128 + bytes.length * 10);
    return {
      text: bytes.toString("latin1"),
      bytes_hex: bytes.toString("hex"),
      encoding: "latin1",
      trust: "observed-untrusted",
    };
  }
}

interface Section {
  readonly index: number;
  readonly name: string | null;
  readonly type: number;
  readonly flags: bigint;
  readonly offset: bigint;
  readonly size: bigint;
}
interface NamedSections {
  readonly matched: readonly Section[];
  readonly status: Report["coverage"]["section_names"];
  readonly limitations: readonly string[];
}

const asError = (cause: unknown): ElfNotesParseError | undefined => {
  if (cause instanceof ElfNotesParseError) return cause;
  if (cause instanceof ElfStructureError)
    return new ElfNotesParseError(
      cause.kind,
      cause.message,
      undefined,
      undefined,
      undefined,
      {
        cause,
      },
    );
  return undefined;
};

const unknownBuildId = (reason: string): BuildId => ({
  status: "unknown",
  hex: null,
  ids: [],
  sources: [],
  reason,
  examined_entries: null,
});

/** Preserve every header scan while retaining only requested name interpretations. */
const namedSections = (
  bytes: Buffer,
  elf: ElfStructure,
  budget: Budget,
  wanted: ReadonlySet<string>,
): NamedSections => {
  let names: Buffer | null = null;
  let status: NamedSections["status"] = "complete";
  const limitations: string[] = [];
  if (elf.sectionCount > 0) {
    if (elf.sectionNameIndex === 0) {
      status = "unavailable";
      limitations.push(
        "ELF section names are not declared; named-section absence is unknown.",
      );
    } else {
      const table = elf.section(elf.sectionNameIndex);
      if (table.type !== 3 || (table.flags & 0x800n) !== 0n) {
        status = "unavailable";
        limitations.push(
          "ELF section names are not an uncompressed SHT_STRTAB; named-section absence is unknown.",
        );
      } else {
        try {
          const location = elf.range(
            table.offset,
            table.size,
            "ELF section-name table",
          );
          names = bytes.subarray(
            location.offset,
            location.offset + location.bytes,
          );
          if (
            names.length === 0 ||
            names[0] !== 0 ||
            names[names.length - 1] !== 0
          ) {
            status = "partial";
            limitations.push(
              "The section-name string table lacks canonical boundary NUL bytes; unknown names may hide additional declarations.",
            );
          }
        } catch (cause) {
          if (!(cause instanceof ElfStructureError)) throw cause;
          status = "unavailable";
          limitations.push(
            "The declared section-name table is not wholly file-backed; named-section absence is unknown.",
          );
        }
      }
    }
  }
  const cache = new Map<number, string | null>();
  const matched: Section[] = [];
  for (let index = 0; index < elf.sectionCount; index++) {
    budget.active();
    const section = elf.section(index);
    let name: string | null = null;
    if (names !== null) {
      const cached = cache.get(section.nameOffset);
      if (cached !== undefined) name = cached;
      else if (cache.has(section.nameOffset)) name = null;
      else {
        budget.charge(128);
        if (section.nameOffset < names.length) {
          const end = names.indexOf(0, section.nameOffset);
          if (end >= 0)
            name = budget.text(names.subarray(section.nameOffset, end));
        }
        cache.set(section.nameOffset, name);
        if (name === null) status = "partial";
      }
    }
    if (name !== null && wanted.has(name)) {
      budget.charge(256);
      matched.push({
        index,
        name,
        type: section.type,
        flags: section.flags,
        offset: section.offset,
        size: section.size,
      });
    }
  }
  if (status === "partial")
    limitations.push(
      "Incomplete section names may hide duplicate linkage declarations; only raw known declarations are retained until uniqueness is qualified.",
    );
  return { matched, status, limitations };
};

const locationOf = (section: Section, elf: ElfStructure): Range | null => {
  if (section.type === 8) return null;
  try {
    return elf.range(section.offset, section.size, "ELF debug section");
  } catch (cause) {
    if (cause instanceof ElfStructureError) return null;
    throw cause;
  }
};

type Located = {
  readonly status: Report["debuglink"]["status"];
  readonly section_indices: number[];
  readonly location: Range | null;
  readonly reason: string | null;
  readonly body: Buffer | null;
};
const locate = (
  bytes: Buffer,
  elf: ElfStructure,
  sections: NamedSections,
  name: SectionName,
): Located => {
  const found = sections.matched.filter((section) => section.name === name);
  const indices = found.map((section) => section.index);
  if (found.length > 1)
    return {
      status: "malformed",
      section_indices: indices,
      location: null,
      reason: "duplicate_section",
      body: null,
    };
  const one = found[0];
  const location = one === undefined ? null : locationOf(one, elf);
  if (sections.status !== "complete")
    return {
      status: "unknown",
      section_indices: indices,
      location,
      reason: "section_names_incomplete",
      body: null,
    };
  if (one === undefined)
    return {
      status: "absent",
      section_indices: indices,
      location: null,
      reason: null,
      body: null,
    };
  if (location === null)
    return {
      status: "malformed",
      section_indices: indices,
      location: null,
      reason: one.type === 8 ? "not_file_backed" : "section_range_outside_file",
      body: null,
    };
  if ((one.flags & 0x800n) !== 0n)
    return {
      status: "unsupported",
      section_indices: indices,
      location,
      reason: "section_compressed",
      body: null,
    };
  return {
    status: "present",
    section_indices: indices,
    location,
    reason: null,
    body: bytes.subarray(location.offset, location.offset + location.bytes),
  };
};
const declaration = (located: Located) => ({
  status: located.status,
  section_indices: located.section_indices,
  location: located.location,
  reason: located.reason,
});

const readDebuglink = (
  located: Located,
  little: boolean,
  budget: Budget,
): Report["debuglink"] => {
  const result: Report["debuglink"] = {
    ...declaration(located),
    filename: null,
    crc32_hex: null,
  };
  const body = located.body;
  if (body === null) return result;
  const nul = body.indexOf(0);
  if (nul < 0)
    return { ...result, status: "malformed", reason: "unterminated_name" };
  result.filename = budget.filename(body.subarray(0, nul));
  const crcOffset = Math.ceil((nul + 1) / 4) * 4;
  if (crcOffset + 4 > body.length)
    return { ...result, status: "malformed", reason: "truncated_crc32" };
  result.crc32_hex = (
    little ? body.readUInt32LE(crcOffset) : body.readUInt32BE(crcOffset)
  )
    .toString(16)
    .padStart(8, "0");
  if (nul === 0)
    return { ...result, status: "malformed", reason: "empty_name" };
  if (crcOffset + 4 !== body.length)
    return {
      ...result,
      status: "malformed",
      reason: "extraneous_bytes_after_crc32",
    };
  return result;
};

const readAltlink = (
  located: Located,
  budget: Budget,
): Report["debugaltlink"] => {
  const result: Report["debugaltlink"] = {
    ...declaration(located),
    filename: null,
    build_id_hex: null,
  };
  const body = located.body;
  if (body === null) return result;
  const nul = body.indexOf(0);
  if (nul < 0)
    return { ...result, status: "malformed", reason: "unterminated_name" };
  result.filename = budget.filename(body.subarray(0, nul));
  const identity = body.subarray(nul + 1);
  budget.charge(identity.length * 2);
  if (identity.length > 0) result.build_id_hex = identity.toString("hex");
  if (nul === 0)
    return { ...result, status: "malformed", reason: "empty_name" };
  if (identity.length === 0)
    return { ...result, status: "malformed", reason: "missing_build_id" };
  return result;
};

const readDebugdata = (located: Located): Report["debugdata"] => {
  const result: Report["debugdata"] = {
    ...declaration(located),
    xz_magic: null,
  };
  if (located.body === null) return result;
  if (located.body.length < 6)
    return { ...result, status: "malformed", reason: "truncated_xz_magic" };
  result.xz_magic = located.body
    .subarray(0, 6)
    .equals(Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0]));
  if (!result.xz_magic)
    return { ...result, status: "unsupported", reason: "not_xz_magic" };
  return result;
};

const observeBuildId = (
  bytes: Buffer,
  artifact: Artifact,
  input: InspectElfDebugLinkInput,
  budget: Budget,
  candidate: boolean,
): BuildId => {
  // The pending build-ID/result metadata is admitted before the note reader,
  // allowing a qualified unknown after a candidate note-budget refusal.
  budget.charge(1024);
  try {
    const notes = parseElfNotes(
      bytes,
      artifact,
      {
        path: artifact.path,
        max_file_bytes: candidate
          ? input.max_candidate_file_bytes
          : input.max_file_bytes,
        max_entries: input.max_entries,
        max_decoded_bytes: input.max_decoded_bytes,
      },
      budget.signal,
      budget.accounting,
    );
    if (!notes.ok) {
      if (
        notes.error.kind === "cancelled" ||
        (!candidate && notes.error.kind === "limit")
      )
        throw notes.error;
      return unknownBuildId(
        notes.error.kind === "limit"
          ? "candidate_note_budget_exceeded"
          : "note_tables_" + notes.error.kind,
      );
    }
    const sources: BuildId["sources"] = [];
    const ids = new Set<string>();
    let empty = false;
    for (const note of notes.value.entries) {
      budget.active();
      if (note.type !== 3 || note.owner_bytes_hex !== "474e5500") continue;
      budget.charge(512);
      const hex = note.gnu?.build_id_hex ?? "";
      sources.push({
        hex,
        table_kind: note.table_kind,
        table_index: note.table_index,
        note: note.location,
        descriptor: note.descriptor.location,
      });
      if (hex === "") empty = true;
      else if (!ids.has(hex)) {
        budget.charge(128);
        ids.add(hex);
      }
    }
    const values = [...ids];
    const count = notes.value.coverage.examined_entries;
    if (empty)
      return {
        status: "unknown",
        hex: null,
        ids: values,
        sources,
        reason: "empty_build_id_declaration",
        examined_entries: count,
      };
    if (values.length > 1)
      return {
        status: "conflict",
        hex: null,
        ids: values,
        sources,
        reason: "multiple_build_ids",
        examined_entries: count,
      };
    return {
      status: values.length === 1 ? "observed" : "absent",
      hex: values[0] ?? null,
      ids: values,
      sources,
      reason: null,
      examined_entries: count,
    };
  } catch (cause) {
    if (
      candidate &&
      cause instanceof ElfNotesParseError &&
      cause.kind === "limit"
    )
      return unknownBuildId("candidate_note_budget_exceeded");
    throw cause;
  }
};

const lookupPaths = (
  report: Report,
  budget: Budget,
): Report["lookup_paths"] => {
  const result: Report["lookup_paths"] = [];
  const add = (
    kind: Report["lookup_paths"][number]["kind"],
    pieces: readonly string[],
  ) => {
    budget.charge(256 + pieces.reduce((n, piece) => n + piece.length, 0) * 8);
    result.push({
      kind,
      path: pieces.join(""),
      origin: "conventional-gnu",
      trust: "untrusted-derived",
    });
  };
  const addBuild = (kind: "build_id" | "alt_build_id", hex: string | null) => {
    if (hex === null) return;
    // Admission precedes suffix slicing and path construction.
    budget.charge(hex.length * 2);
    add(kind, [
      "/usr/lib/debug/.build-id/",
      hex.slice(0, 2),
      "/",
      hex.slice(2),
      ".debug",
    ]);
  };
  addBuild(
    "build_id",
    report.build_id.status === "observed" ? report.build_id.hex : null,
  );
  const name =
    report.debuglink.status === "present"
      ? report.debuglink.filename?.text
      : undefined;
  if (
    name !== undefined &&
    name !== "" &&
    name !== "." &&
    name !== ".." &&
    !/[\\/]/u.test(name)
  ) {
    const path = report.artifact.path;
    const drive = /^([A-Za-z]):[\\/]/u.exec(path);
    const windows = drive !== null || path.startsWith("\\");
    const at = windows
      ? Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"))
      : path.lastIndexOf("/");
    const directory = at === 0 ? path.slice(0, 1) : path.slice(0, at);
    const separator = windows ? "\\" : "/";
    const trailing = directory.endsWith(separator) ? "" : separator;
    add("same_directory", [directory, trailing, name]);
    add("debug_subdirectory", [directory, trailing, ".debug", separator, name]);
    let relative: string;
    if (!windows) relative = directory.slice(1);
    else {
      const rest = drive === null ? directory : directory.slice(2);
      relative = [
        ...(drive?.[1] === undefined ? [] : [drive[1]]),
        ...rest.split(/[\\/]+/u).filter((piece) => piece.length > 0),
      ].join("/");
    }
    add("global_debug_directory", [
      "/usr/lib/debug/",
      relative,
      relative === "" ? "" : "/",
      name,
    ]);
  }
  addBuild(
    "alt_build_id",
    report.debugaltlink.status === "present"
      ? report.debugaltlink.build_id_hex
      : null,
  );
  return result;
};

const pendingVerification = (
  report: Report,
  candidatePath: string,
): Verification => ({
  candidate_path: candidatePath,
  status: "incomplete",
  reason: "candidate_phase_incomplete",
  crc32: {
    status: "unavailable",
    expected_hex: report.debuglink.crc32_hex,
    observed_hex: null,
    reason: "candidate_phase_incomplete",
  },
  build_id: {
    status: "unavailable",
    binary_hex: report.build_id.hex,
    candidate_hex: null,
    reason: "candidate_phase_incomplete",
  },
});

/** Inspect one whole ELF's separate-debug declarations without looking up files. */
export const parseElfDebugLink = (
  bytes: Buffer,
  artifact: Artifact,
  input: InspectElfDebugLinkInput,
  signal?: AbortSignal,
  accounting: Accounting = { used: 0 },
): Result<Report, ElfNotesParseError> => {
  try {
    const budget = new Budget(input.max_decoded_bytes, signal, accounting);
    budget.charge(
      8192 +
        artifact.path.length * 16 +
        (input.candidate_path?.length ?? 0) * 8,
    );
    const framed = readElfStructure(bytes);
    if (!framed.ok) throw framed.error;
    const elf = framed.value;
    const names = namedSections(bytes, elf, budget, new Set(LINK_NAMES));
    const sections: Report["sections"] = [];
    for (const section of names.matched) {
      budget.charge(512);
      const location = locationOf(section, elf);
      sections.push({
        index: section.index,
        name: section.name as SectionName,
        type: section.type,
        flags_hex: "0x" + section.flags.toString(16),
        declared_location: {
          offset_hex: "0x" + section.offset.toString(16),
          bytes_hex: "0x" + section.size.toString(16),
        },
        location,
        sha256:
          location === null
            ? null
            : createHash("sha256")
                .update(
                  bytes.subarray(
                    location.offset,
                    location.offset + location.bytes,
                  ),
                )
                .digest("hex"),
      });
    }
    const build = observeBuildId(bytes, artifact, input, budget, false);
    const result: Report = {
      artifact,
      format: elf.bits === 32 ? "elf32" : "elf64",
      byte_order: elf.little ? "little" : "big",
      machine: elf.machine,
      type: elf.type,
      type_name: elfObjectTypeName(elf.type),
      sections,
      debuglink: readDebuglink(
        locate(bytes, elf, names, ".gnu_debuglink"),
        elf.little,
        budget,
      ),
      debugaltlink: readAltlink(
        locate(bytes, elf, names, ".gnu_debugaltlink"),
        budget,
      ),
      debugdata: readDebugdata(locate(bytes, elf, names, ".gnu_debugdata")),
      build_id: build,
      lookup_paths: [],
      candidate: null,
      verification: null,
      coverage: {
        status:
          names.status === "complete" && build.status !== "unknown"
            ? "complete"
            : "partial",
        examined_sections: elf.sectionCount,
        section_names: names.status,
        examined_note_entries: build.examined_entries,
      },
      limitations: [...LIMITATIONS, ...names.limitations],
    };
    result.lookup_paths = lookupPaths(result, budget);
    if (
      result.debuglink.filename !== null &&
      result.debuglink.status === "present" &&
      (result.debuglink.filename.text === "." ||
        result.debuglink.filename.text === ".." ||
        /[\\/]/u.test(result.debuglink.filename.text))
    )
      result.limitations.push(
        "The debuglink name is not a single path segment; directory lookup strings were not derived.",
      );
    if (build.status === "unknown" || build.status === "conflict")
      result.limitations.push(
        "The source GNU build-id is unqualified or conflicting; no source build-id was selected.",
      );
    if (input.candidate_path !== undefined)
      result.verification = pendingVerification(result, input.candidate_path);
    return ok(result);
  } catch (cause) {
    const issue = asError(cause);
    if (issue !== undefined) return err(issue);
    throw cause;
  }
};

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++)
    crc = (crc & 1) === 0 ? crc >>> 1 : (crc >>> 1) ^ 0xedb88320;
  return crc >>> 0;
});
const crc32 = (bytes: Buffer, budget: Budget): string => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    if ((i & 4095) === 0) budget.active();
    crc = (CRC_TABLE[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8)) >>> 0;
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
};

const candidateFacts = (
  bytes: Buffer,
  artifact: Artifact,
  input: InspectElfDebugLinkInput,
  budget: Budget,
): NonNullable<Report["candidate"]> => {
  // Candidate identity/check/unknown fields are bounded structural output, not
  // a fixed percentage reservation for an unseen note report.
  budget.charge(4096 + artifact.path.length * 8);
  const candidate: NonNullable<Report["candidate"]> = {
    artifact,
    crc32_hex: crc32(bytes, budget),
    elf_status: "not_elf",
    format: null,
    byte_order: null,
    debug_info: "not_elf",
    symtab: "not_elf",
    build_id: unknownBuildId("candidate_not_elf"),
    limitations: [],
  };
  if (bytes.length < 4 || bytes.readUInt32BE(0) !== 0x7f454c46) {
    candidate.limitations.push(
      "The candidate is not an ELF file; whole-file CRC/SHA remain observed but ELF declarations are unavailable.",
    );
    return candidate;
  }
  const framed = readElfStructure(bytes);
  if (!framed.ok) {
    candidate.elf_status = framed.error.kind;
    candidate.debug_info = "unknown";
    candidate.symtab = "unknown";
    candidate.build_id = unknownBuildId("candidate_elf_" + framed.error.kind);
    candidate.limitations.push(
      "The candidate ELF framing is unqualified: " + framed.error.message,
    );
    return candidate;
  }
  const elf = framed.value;
  candidate.elf_status = "decoded";
  candidate.format = elf.bits === 32 ? "elf32" : "elf64";
  candidate.byte_order = elf.little ? "little" : "big";
  const names = namedSections(
    bytes,
    elf,
    budget,
    new Set([".debug_info", ".zdebug_info", ".symtab"]),
  );
  const presence = (
    wanted: readonly string[],
  ): "present" | "absent" | "unknown" =>
    names.matched.some(
      (section) => section.name !== null && wanted.includes(section.name),
    )
      ? "present"
      : names.status === "complete"
        ? "absent"
        : "unknown";
  candidate.debug_info = presence([".debug_info", ".zdebug_info"]);
  candidate.symtab = presence([".symtab"]);
  candidate.build_id = observeBuildId(bytes, artifact, input, budget, true);
  candidate.limitations.push(...names.limitations);
  if (
    candidate.build_id.status === "unknown" ||
    candidate.build_id.status === "conflict"
  )
    candidate.limitations.push(
      "The candidate GNU build-id is unqualified, conflicting or exceeded a note decoding budget; its complete CRC/SHA do not make that check available.",
    );
  return candidate;
};

const verificationOf = (
  report: Report,
  candidate: NonNullable<Report["candidate"]>,
): Verification => {
  const expectedCrc = report.debuglink.crc32_hex;
  const crc: Verification["crc32"] =
    report.debuglink.status === "present" && expectedCrc !== null
      ? {
          status: expectedCrc === candidate.crc32_hex ? "match" : "mismatch",
          expected_hex: expectedCrc,
          observed_hex: candidate.crc32_hex,
          reason: null,
        }
      : {
          status: "unavailable",
          expected_hex: expectedCrc,
          observed_hex: candidate.crc32_hex,
          reason: "source_debuglink_" + report.debuglink.status,
        };
  const sourceId =
    report.build_id.status === "observed" ? report.build_id.hex : null;
  const candidateId =
    candidate.build_id.status === "observed" ? candidate.build_id.hex : null;
  const build: Verification["build_id"] =
    sourceId !== null && candidateId !== null
      ? {
          status: sourceId === candidateId ? "match" : "mismatch",
          binary_hex: sourceId,
          candidate_hex: candidateId,
          reason: null,
        }
      : {
          status: "unavailable",
          binary_hex: sourceId,
          candidate_hex: candidateId,
          reason:
            sourceId === null
              ? "source_build_id_" + report.build_id.status
              : "candidate_build_id_" + candidate.build_id.status,
        };
  const mismatch = crc.status === "mismatch" || build.status === "mismatch";
  const matching =
    Number(crc.status === "match") + Number(build.status === "match");
  return {
    candidate_path: candidate.artifact.path,
    status: mismatch
      ? "does_not_match"
      : matching === 2
        ? "matches"
        : matching === 1
          ? "partial_match"
          : "cannot_verify",
    reason: mismatch
      ? crc.status === "mismatch" && build.status === "mismatch"
        ? "crc32_and_build_id_mismatch"
        : crc.status === "mismatch"
          ? "crc32_mismatch"
          : "build_id_mismatch"
      : matching === 2
        ? null
        : matching === 1
          ? "one_check_unavailable"
          : "no_comparable_identity",
    crc32: crc,
    build_id: build,
  };
};

/** Compare only one caller-selected whole candidate, never a derived lookup path. */
export const verifyElfDebugCandidate = (
  report: Report,
  bytes: Buffer,
  artifact: Artifact,
  input: InspectElfDebugLinkInput,
  signal?: AbortSignal,
  accounting: Accounting = { used: 0 },
): Result<Report, ElfNotesParseError> => {
  try {
    const budget = new Budget(input.max_decoded_bytes, signal, accounting);
    budget.active();
    const candidate = candidateFacts(bytes, artifact, input, budget);
    return ok({
      ...report,
      candidate,
      verification: verificationOf(report, candidate),
      limitations: [...report.limitations, ...candidate.limitations],
    });
  } catch (cause) {
    const issue = asError(cause);
    if (issue !== undefined) return err(issue);
    throw cause;
  }
};
