import { createHash } from "node:crypto";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import {
  gamecubeDolAdmissionSchema,
  type GamecubeDolAdmission,
} from "../domain/gamecubeDolAdmission.js";
import type { JsonValue } from "../domain/jsonValue.js";
import {
  nativeLoadImageSchema,
  type NativeLoadImage,
  type NativeLoadImageCheck,
  type NativeLoadImageObservation,
} from "../domain/native/nativeLoadImage.js";
import { err, ok, type Result } from "../domain/result.js";
import {
  GHIDRA_GAMECUBE_DOL_LANGUAGE,
  GHIDRA_GAMECUBE_DOL_LIMITATIONS,
} from "./GhidraDolProfile.js";

type DolTarget = Extract<BinaryTarget, { format: "gamecube-dol" }>;
type Mapping = NativeLoadImageObservation["mappings"][number];

/** Independently streamed immutable source identity and header/section slices. */
export interface DolSnapshotDigests {
  readonly sha256: string;
  readonly bytes: number;
  readonly headerSha256: string;
  /** One source slice digest per admitted section, in original slot order. */
  readonly sectionSha256: readonly string[];
}

const hex = (value: number): string => `0x${value.toString(16)}`;
const factOrder = (
  left: { readonly start: string; readonly address_space: string },
  right: { readonly start: string; readonly address_space: string },
): number =>
  left.address_space < right.address_space
    ? -1
    : left.address_space > right.address_space
      ? 1
      : left.start < right.start
        ? -1
        : left.start > right.start
          ? 1
          : 0;

/** Fixed property order for semantic checks, with missing permissions explicit. */
const mappingFacts = (mapping: Mapping) => ({
  start: mapping.start,
  end: mapping.end,
  length: mapping.length,
  file_offset: mapping.file_offset,
  sha256: mapping.sha256,
  source_file_index: mapping.source_file_index,
  initialized: mapping.initialized,
  loaded: mapping.loaded,
  overlay: mapping.overlay,
  address_space: mapping.address_space,
  readable: mapping.readable ?? null,
  writable: mapping.writable ?? null,
  executable: mapping.executable ?? null,
});

const expectedSectionMappings = (
  admission: GamecubeDolAdmission,
  snapshot: DolSnapshotDigests,
) =>
  admission.header.sections
    .map((section, index) => ({
      start: hex(section.address),
      end: hex(section.address + section.size - 1),
      length: section.size,
      file_offset: section.fileOffset,
      sha256: snapshot.sectionSha256[index]!,
      source_file_index: 0,
      initialized: true,
      loaded: true,
      overlay: false,
      address_space: "ram",
      readable: true,
      writable: section.kind === "data",
      executable: section.kind === "text",
    }))
    .sort(factOrder);

const expectedBssMappings = (admission: GamecubeDolAdmission) =>
  admission.header.bssGaps.map((gap) => ({
    start: hex(gap.address),
    end: hex(gap.address + gap.size - 1),
    length: gap.size,
    file_offset: null,
    sha256: null,
    source_file_index: null,
    initialized: false,
    loaded: true,
    overlay: false,
    address_space: "ram",
    readable: true,
    writable: true,
    executable: false,
  }));

/** Bridge coordinates have a uint64 offset and optional percent-encoded space. */
const mappingOffset = (source: string, addressSpace: string) => {
  const parsed = /^(?:([^:]+):)?0x([0-9a-f]{1,16})$/u.exec(source);
  if (parsed === null) return undefined;
  if (parsed[1] !== undefined) {
    try {
      if (decodeURIComponent(parsed[1]) !== addressSpace) return undefined;
    } catch {
      return undefined;
    }
  }
  return BigInt(`0x${parsed[2]}`);
};

const mappingRange = (mapping: Mapping) => {
  const start = mappingOffset(mapping.start, mapping.address_space);
  const end = mappingOffset(mapping.end, mapping.address_space);
  if (start === undefined || end === undefined || end < start) return undefined;
  return { start, end };
};

/** Compare every source section and exact BSS gaps without inventing BSS bytes. */
export const attestGhidraDolLoadImage = (
  snapshot: DolSnapshotDigests,
  target: DolTarget,
  observations: NativeLoadImageObservation,
): Result<NativeLoadImage, string> => {
  const parsed = gamecubeDolAdmissionSchema.safeParse(target.gamecubeDol);
  if (!parsed.success || target.architecture !== parsed.data.architecture)
    return err("DOL load-image target contains an invalid admission binding");
  const admission = parsed.data;
  if (
    snapshot.sha256 !== target.sha256 ||
    snapshot.bytes !== admission.fileBytes
  )
    return err(
      "DOL immutable source identity or byte length differs from admission",
    );
  const headerSha256 = createHash("sha256")
    .update(Buffer.from(admission.header.rawHeaderHex, "hex"))
    .digest("hex");
  if (snapshot.headerSha256 !== headerSha256)
    return err(
      "DOL captured header digest differs from its admitted raw header",
    );
  if (
    snapshot.sectionSha256.length !== admission.header.sections.length ||
    admission.header.sections.some(
      (_, index) =>
        !/^[a-f0-9]{64}$/u.test(snapshot.sectionSha256[index] ?? ""),
    )
  )
    return err("DOL captured section digests do not cover every admitted slot");
  if (
    observations.mappings.some((mapping) => mappingRange(mapping) === undefined)
  )
    return err(
      "DOL load-image observations contain malformed mapping coordinates",
    );
  const checks: NativeLoadImageCheck[] = [];
  const check = (
    name: string,
    expected: JsonValue,
    observed: JsonValue,
    location?: { readonly fileOffset: number | null; readonly address: string },
  ): void => {
    checks.push({
      name,
      matched: JSON.stringify(expected) === JSON.stringify(observed),
      expected,
      observed,
      file_offset: location?.fileOffset ?? null,
      address: location?.address ?? null,
    });
  };
  const expectedFiles = expectedSectionMappings(admission, snapshot);
  const observedFiles = observations.mappings
    .filter((mapping) => mapping.source_file_index !== null)
    .map(mappingFacts)
    .sort(factOrder);
  const bss = admission.header.bss;
  const bssStart = BigInt(bss.address);
  const bssEnd = bssStart + BigInt(bss.size);
  const bssMappings = observations.mappings.filter((mapping) => {
    if (mapping.source_file_index !== null || mapping.address_space !== "ram")
      return false;
    const range = mappingRange(mapping)!;
    return bss.size > 0 && range.start < bssEnd && range.end >= bssStart;
  });
  const observedBss = bssMappings.map(mappingFacts).sort(factOrder);
  const expectedBss = expectedBssMappings(admission);
  const source = observations.source_files[0];
  check("executable_format", "Raw Binary", observations.executable_format);
  check(
    "language_id",
    GHIDRA_GAMECUBE_DOL_LANGUAGE.languageId,
    observations.language_id,
  );
  check(
    "compiler_spec_id",
    GHIDRA_GAMECUBE_DOL_LANGUAGE.compilerSpecId,
    observations.compiler_spec_id,
  );
  check("image_base", "0x0", observations.image_base);
  check("default_address_space", "ram", observations.default_address_space);
  check("source_file_count", 1, observations.source_files.length);
  check("source_file_size", snapshot.bytes, source?.size ?? null);
  check(
    "original_file_sha256",
    snapshot.sha256,
    source?.original_sha256 ?? null,
  );
  check(
    "modified_file_sha256",
    snapshot.sha256,
    source?.modified_sha256 ?? null,
  );
  check("section_mappings", expectedFiles, observedFiles);
  check("bss_gap_mappings", expectedBss, observedBss);
  for (const mapping of observations.mappings) {
    const expected =
      mapping.source_file_index !== null
        ? expectedFiles.find(
            (item) =>
              item.start === mapping.start &&
              item.address_space === mapping.address_space,
          )
        : bssMappings.includes(mapping)
          ? expectedBss.find((item) => item.start === mapping.start)
          : undefined;
    if (mapping.source_file_index !== null || bssMappings.includes(mapping))
      check(
        `mapping ${mapping.block} at ${mapping.start}`,
        expected ?? null,
        mappingFacts(mapping),
        { fileOffset: mapping.file_offset, address: mapping.start },
      );
  }
  check(
    "initialized_unbacked_mappings",
    0,
    observations.mappings.filter(
      (mapping) => mapping.initialized && mapping.source_file_index === null,
    ).length,
  );
  check(
    "header_entry",
    admission.entryPoint,
    observations.entry_points.find((entry) => entry === admission.entryPoint) ??
      null,
  );
  check("relocation_records", [], observations.relocations);
  return ok(
    nativeLoadImageSchema.parse({
      status: checks.every((item) => item.matched) ? "verified" : "mismatch",
      format: "gamecube-dol",
      target_sha256: target.sha256,
      gamecube_dol: admission,
      observations,
      checks,
      limitations: [
        ...GHIDRA_GAMECUBE_DOL_LIMITATIONS,
        "Verification compares immutable source/header/section digests, complete used-section mappings and their permissions, exact uninitialized BSS gaps, and inclusion of the header entry. Mapping ends are inclusive.",
        "Additional language-defined uninitialized memory outside BSS and additional entry points remain observations; their origins and runtime behavior are not attested. A digest mismatch identifies a source range, not its first differing byte.",
      ],
    }),
  );
};
