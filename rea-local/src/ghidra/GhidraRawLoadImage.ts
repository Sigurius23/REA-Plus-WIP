// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { JsonValue } from "../domain/jsonValue.js";
import {
  nativeLoadImageSchema,
  type NativeLoadImage,
  type NativeLoadImageCheck,
  type NativeLoadImageObservation,
} from "../domain/native/nativeLoadImage.js";
import { rawBinaryAdmissionSchema } from "../domain/rawBinary.js";
import { err, ok, type Result } from "../domain/result.js";
import { ghidraRawBinaryLanguage } from "./GhidraRawBinaryLanguage.js";

type RawTarget = Extract<BinaryTarget, { format: "raw-binary" }>;

type Check = (
  name: string,
  expected: JsonValue,
  observed: JsonValue,
  location?: { readonly fileOffset: number; readonly address: string | null },
) => void;
const createChecks = () => {
  const checks: NativeLoadImageCheck[] = [];
  const check: Check = (
    name: string,
    expected: JsonValue,
    observed: JsonValue,
    location,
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
  return { checks, check };
};

const checkSourceIdentity = (
  check: Check,
  observations: NativeLoadImageObservation,
  snapshot: { readonly sha256: string; readonly bytes: number },
): void => {
  const source = observations.source_files[0];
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
};

const checkA32Context = (
  check: Check,
  observations: NativeLoadImageObservation,
  entry: { readonly entryPoint: string; readonly entryOffset: number },
): void => {
  const { entryPoint, entryOffset } = entry;

  const contexts = observations.entry_context.filter(
    (context) => context.address === entryPoint,
  );
  const modes =
    contexts[0]?.registers.filter((register) => register.name === "TMode") ??
    [];
  check("entry_context_count", 1, contexts.length, {
    fileOffset: entryOffset,
    address: entryPoint,
  });
  check("entry_TMode_count", 1, modes.length, {
    fileOffset: entryOffset,
    address: entryPoint,
  });
  check("entry_TMode", "0x0", modes[0]?.value_hex ?? null, {
    fileOffset: entryOffset,
    address: entryPoint,
  });
};

const checkMappingProperties = (
  check: Check,
  mapping: NativeLoadImageObservation["mappings"][number] | undefined,
  addressSpace: string,
): void => {
  check("mapping.source_file_index", 0, mapping?.source_file_index ?? null);
  check("mapping.initialized", true, mapping?.initialized ?? null);
  check("mapping.loaded", true, mapping?.loaded ?? null);
  check("mapping.overlay", false, mapping?.overlay ?? null);
  check("mapping.address_space", addressSpace, mapping?.address_space ?? null);
};

const checkFileMapping = (
  check: Check,
  mapping: NativeLoadImageObservation["mappings"][number] | undefined,
  expected: {
    readonly addressSpace: string;
    readonly loadAddress: string;
    readonly end: string;
    readonly bytes: number;
    readonly sha256: string;
  },
): void => {
  checkMappingProperties(check, mapping, expected.addressSpace);
  const start = mapping?.start ?? null;
  check("mapping.file_offset", 0, mapping?.file_offset ?? null, {
    fileOffset: 0,
    address: start,
  });
  check("mapping.start", expected.loadAddress, mapping?.start ?? null, {
    fileOffset: 0,
    address: start,
  });
  check("mapping.end", expected.end, mapping?.end ?? null, {
    fileOffset: 0,
    address: mapping?.end ?? null,
  });
  check("mapping.length", expected.bytes, mapping?.length ?? null, {
    fileOffset: 0,
    address: start,
  });
  check("mapping.sha256", expected.sha256, mapping?.sha256 ?? null, {
    fileOffset: 0,
    address: start,
  });
};

/** Compare a committed whole-file raw interpretation with measured import facts. */
export const attestGhidraRawBinaryLoadImage = (
  snapshot: { readonly sha256: string; readonly bytes: number },
  target: RawTarget,
  observations: NativeLoadImageObservation,
): Result<NativeLoadImage, string> => {
  const parsed = rawBinaryAdmissionSchema.safeParse(target.rawBinary);
  if (!parsed.success || parsed.data.architecture !== target.architecture)
    return err(
      "Raw load-image target contains an invalid or conflicting admission binding",
    );
  const raw = parsed.data;
  if (snapshot.sha256 !== target.sha256 || snapshot.bytes !== raw.fileBytes)
    return err(
      "Ghidra raw snapshot identity or byte length differs from the admitted target",
    );
  const language = ghidraRawBinaryLanguage(raw.architecture);
  const base = BigInt(raw.loadAddress);
  const entryOffset = Number(BigInt(raw.entryPoint) - base);
  const end = `0x${(base + BigInt(snapshot.bytes) - 1n).toString(16)}`;
  const { checks, check } = createChecks();
  check("executable_format", "Raw Binary", observations.executable_format);
  check("language_id", language.languageId, observations.language_id);
  check(
    "compiler_spec_id",
    language.compilerSpecId,
    observations.compiler_spec_id,
  );
  // BinaryLoader's file block base is independent from Program's image base.
  check("image_base", "0x0", observations.image_base);
  check(
    "default_address_space",
    language.defaultAddressSpace,
    observations.default_address_space,
  );
  checkSourceIdentity(check, observations, snapshot);
  const mappings = observations.mappings.filter(
    (mapping) => mapping.source_file_index !== null,
  );
  const mapping = mappings[0];
  check("file_mapping_count", 1, mappings.length);
  check(
    "initialized_unbacked_mappings",
    0,
    observations.mappings.filter(
      (mapping) => mapping.initialized && mapping.source_file_index === null,
    ).length,
  );
  checkFileMapping(check, mapping, {
    addressSpace: language.defaultAddressSpace,
    loadAddress: raw.loadAddress,
    end,
    bytes: snapshot.bytes,
    sha256: snapshot.sha256,
  });
  check(
    "selected_entry",
    raw.entryPoint,
    observations.entry_points.find((entry) => entry === raw.entryPoint) ?? null,
    { fileOffset: entryOffset, address: raw.entryPoint },
  );
  check("relocation_records", [], observations.relocations);
  if (raw.architecture === "arm")
    checkA32Context(check, observations, {
      entryPoint: raw.entryPoint,
      entryOffset,
    });
  return ok(
    nativeLoadImageSchema.parse({
      status: checks.every((check) => check.matched) ? "verified" : "mismatch",
      format: "raw-binary",
      target_sha256: target.sha256,
      raw_binary: raw,
      observations,
      checks,
      limitations: [
        "Raw binary is an explicit caller-selected interpretation, not a file-format or CPU identification inferred from bytes. The language and compiler specification are analysis conventions, not original producer identity.",
        "Verification covers the complete original and modified source identity, one initialized loaded non-overlay file mapping at loadAddress, the independently declared entryPoint and the fixed language/address space. Program image base is a separate observed coordinate.",
        "Additional language-defined uninitialized memory, such as 6502 zero page and stack, remains observed but is not attested as file bytes. Additional external entry points are preserved without attesting their origin or behavior.",
        "The ARM profile checks measured TMode=0 at the selected entry for A32 decoding. Other modes, Thumb pointers, alternate byte order, reset vectors, device registers, board memory maps and actual runtime or boot behavior remain unverified.",
        "Mapping ends are inclusive. A differing memory digest identifies the affected mapping rather than its first changed byte. No target execution or modification of original bytes occurs.",
      ],
    }),
  );
};
