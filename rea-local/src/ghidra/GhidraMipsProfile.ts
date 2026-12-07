import type {
  BinaryTarget,
  MipsElfMetadata,
} from "../domain/binaryTargetTypes.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import { err, ok, type Result } from "../domain/result.js";
import type { JsonValue } from "../domain/jsonValue.js";
import { ghidraMipsSoftFloatLanguage } from "./GhidraMipsSoftFloat.js";

interface GnuDeclarations {
  readonly fpAbi: string | null;
  readonly msa: string | null;
}

/** Interpret admitted GNU file declarations once; the source inspection remains lossless. */
const gnuDeclarations = (
  metadata: MipsElfMetadata,
): Result<GnuDeclarations, string> => {
  const inspection = metadata.gnuAttributes;
  if (inspection === undefined) return ok({ fpAbi: null, msa: null });
  const values = new Map<string, string>();
  for (const source of inspection.sources) {
    const issue = source.issues[0];
    if (source.parseStatus !== "complete" || issue !== undefined)
      return err(
        `MIPS GNU attribute source at ${source.fileOffset} is not qualified: ${issue?.reason ?? "complete interpretation is unavailable"}`,
      );
    for (const vendor of source.vendors) {
      if (vendor.name.ascii !== "gnu")
        return err(
          "MIPS GNU attribute sources contain an opaque vendor whose compatibility is unqualified.",
        );
      for (const scope of vendor.subsections) {
        if (scope.tag.unsignedDecimal !== "1" || scope.attributes === null)
          return err(
            "MIPS GNU attributes outside file scope have no qualified whole-file ABI interpretation.",
          );
        for (const attribute of scope.attributes) {
          const tag = attribute.tag.unsignedDecimal;
          const value = attribute.value;
          if (tag === "32") {
            if (
              value.kind !== "compatibility" ||
              value.integer.unsignedDecimal !== "0"
            )
              return err(
                "GNU Tag_compatibility declares a toolchain restriction that this analysis profile has not qualified; the compound integer and vendor bytes remain retained.",
              );
            continue;
          }
          if (
            (tag !== "4" && tag !== "8") ||
            value.kind !== "integer" ||
            value.unsignedDecimal === null
          )
            return err(
              `GNU attribute tag ${tag ?? "outside uint64"} has no qualified compatibility interpretation; raw bytes remain retained.`,
            );
          const prior = values.get(tag);
          if (prior !== undefined && prior !== value.unsignedDecimal)
            return err(
              `Different repeated GNU attribute tag ${tag} declarations are preserved; this profile does not merge them.`,
            );
          values.set(tag, value.unsignedDecimal);
        }
      }
    }
  }
  const fpAbi = values.get("4") ?? null;
  const msa = values.get("8") ?? null;
  if (msa !== null && msa !== "0")
    return err(
      "GNU MIPS MSA ABI declarations require a separately qualified vector calling convention.",
    );
  if (
    fpAbi !== null &&
    !["0", "1", "2", "3", "4", "5", "6", "7"].includes(fpAbi)
  )
    return err(
      `GNU MIPS floating-point ABI ${fpAbi} is not a qualified defined value.`,
    );
  if (
    metadata.abiFlags !== undefined &&
    metadata.abiFlags !== null &&
    fpAbi !== null &&
    fpAbi !== "0" &&
    fpAbi !== String(metadata.abiFlags.fpAbi)
  )
    return err(
      "GNU MIPS floating-point ABI conflicts with the separate modern ABI-flags record; both source declarations remain retained.",
    );
  return ok({ fpAbi, msa });
};

/** Also applies to separately qualified PSP records, without changing carved-table policy. */
export const ghidraMipsGnuUnsupportedReason = (
  metadata: MipsElfMetadata,
): string | null => {
  const declarations = gnuDeclarations(metadata);
  return declarations.ok ? null : declarations.error;
};

/** Declaration shape only; the full ABI and source coverage are checked for admission. */
export const isGhidraMipsSoftFloatTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "mips" &&
  target.mips.elfClass === 32 &&
  target.mips.abiFlags?.fpAbi === 3;

/** Shape only; modern ABI/source compatibility is required before import. */
export const isGhidraMipsRelocatableTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "mips" &&
  target.mips.elfClass === 32 &&
  target.mips.type === 1;

/** Shape only; older modern-record executables require their own qualification. */
export const isGhidraMipsOlderTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "mips" &&
  target.mips.elfClass === 32 &&
  target.mips.type === 2 &&
  target.mips.abiFlags !== undefined &&
  target.mips.abiFlags !== null &&
  [0, 0x50000000].includes(target.mips.flags & 0xf0000000);

const boundedDeclarationsUnsupportedReason = (
  metadata: MipsElfMetadata,
  convention: "relocatable" | "older explicit-ABI",
  flagsMask: number,
): string | null => {
  if (
    metadata.identification?.osAbi !== 0 ||
    metadata.identification.abiVersion !== 0
  )
    return `The MIPS ${convention} convention requires captured EI_OSABI/EI_ABIVERSION zero; omitted or other ABI-identification declarations remain unqualified.`;
  const extraFlags = (metadata.flags & ~flagsMask) >>> 0;
  if (extraFlags !== 0)
    return `The MIPS ${convention} convention has unqualified additional header flags 0x${extraFlags.toString(16)}; PIC/CPIC and other loader modes need separate qualification.`;
  const inspection = metadata.gnuAttributes;
  if (
    inspection === undefined ||
    inspection.status !== "complete" ||
    inspection.limitations.length > 0 ||
    inspection.tables.some(
      (table) => table.declared === null || table.examined !== table.declared,
    ) ||
    (metadata.limitations?.length ?? 0) > 0
  )
    return [
      `The MIPS ${convention} convention requires complete examined ABI/GNU declaration-table coverage; partial sources cannot establish an absent conflicting declaration.`,
      ...(metadata.limitations ?? []),
      ...(inspection?.limitations ?? []),
    ].join(" ");
  return null;
};

const softFloatUnsupportedReason = (
  metadata: MipsElfMetadata,
): string | null => {
  const extraFlags = (metadata.flags & ~0x70001001) >>> 0;
  if (extraFlags !== 0)
    return `The private MIPS soft-float lane has unqualified additional header flags 0x${extraFlags.toString(16)}.`;
  const inspection = metadata.gnuAttributes;
  if (
    inspection === undefined ||
    inspection.status !== "complete" ||
    inspection.tables.some(
      (table) => table.declared === null || table.examined !== table.declared,
    ) ||
    (metadata.limitations?.length ?? 0) > 0
  )
    return [
      "The private MIPS soft-float lane requires complete examined ABI/GNU declaration-table coverage; partial facts remain retained and do not establish an absent conflicting declaration.",
      ...(metadata.limitations ?? []),
      ...(inspection?.limitations ?? []),
    ].join(" ");
  return null;
};

/** Recordless ELF32 headers do not declare o32; admission records that assumption. */
export const isGhidraMipsLegacyTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "mips" &&
  target.mips.elfClass === 32 &&
  target.mips.type === 2 &&
  target.mips.abiFlags === null &&
  (target.mips.flags & 0x0000f060) === 0 &&
  [0, 0x50000000, 0x70000000].includes(target.mips.flags & 0xf0000000);

/** Shape only: compatibility is checked before any language is selected. */
export const isGhidraMipsGnuTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "mips" &&
  target.mips.abiFlags === null &&
  (target.mips.flags & 0x00ff0000) === 0 &&
  !isGhidraMipsRelocatableTarget(target) &&
  !isGhidraMipsLegacyTarget(target);

const recordlessReason = (
  metadata: MipsElfMetadata,
  basis: "declared-o32" | "assumed-o32",
): string | null => {
  if (
    basis === "assumed-o32" &&
    (metadata.identification?.osAbi !== 0 ||
      metadata.identification.abiVersion !== 0)
  )
    return "The recordless legacy convention requires captured EI_OSABI and EI_ABIVERSION bytes both zero; omitted or other ABI-identification declarations remain unqualified.";
  const inspection = metadata.gnuAttributes;
  if (inspection === undefined)
    return "The recordless MIPS lane requires an inspected ABI record or explicit inspected GNU file attributes; an uninspected source is not an absent declaration.";
  if (
    inspection.status !== "complete" ||
    inspection.tables.some(
      (table) => table.declared === null || table.examined !== table.declared,
    ) ||
    (basis === "assumed-o32" && inspection.limitations.length > 0) ||
    (metadata.limitations?.length ?? 0) > 0
  )
    return [
      "The recordless MIPS lane requires inspected ABI/GNU declaration tables with complete coverage; partial facts remain retained and do not establish an absent conflicting declaration.",
      ...(metadata.limitations ?? []),
      ...inspection.limitations,
    ].join(" ");
  // Only NOREORDER is qualified in addition to the selected header shape.
  const mask = basis === "assumed-o32" ? 0x70000001 : 0x70001001;
  const extraFlags = (metadata.flags & ~mask) >>> 0;
  if (extraFlags !== 0)
    return `The recordless MIPS lane has unqualified additional header flags 0x${extraFlags.toString(16)}.`;
  const declarations = gnuDeclarations(metadata);
  if (!declarations.ok) return declarations.error;
  if (
    basis === "assumed-o32" &&
    (metadata.flags & 0xf0000000) === 0 &&
    declarations.value.fpAbi === "5"
  )
    return "GNU FPXX requires at least MIPS II; the MIPS-I header and FPXX declaration are incompatible with this qualified analysis convention.";
  if (basis === "assumed-o32")
    return [null, "0", "1", "5"].includes(declarations.value.fpAbi)
      ? null
      : "The recordless legacy analysis convention accepts only absent, no-floating-point, double or FPXX GNU declarations; soft-float and other modes require separate qualification.";
  if (declarations.value.fpAbi !== "1" && declarations.value.fpAbi !== "5")
    return "Without an inspected ABI-flags record, this MIPS lane requires explicit GNU double-precision (1) or FPXX (5) declarations; absent, any, soft-float and other FP modes are not inferred.";
  return null;
};

/** Keep family recognition separate from the deliberately bounded Ghidra lane. */
export const ghidraMipsUnsupportedReason = (
  target: BinaryTarget,
): string | null => {
  if (target.kind !== "executable" || target.architecture !== "mips")
    return null;
  const metadata = target.mips;
  if (target.format !== "elf" || metadata === undefined)
    return "MIPS analysis requires ELF header metadata; a family name alone does not select an ISA or ABI.";
  if (metadata.elfClass !== 32)
    return "This Ghidra MIPS lane supports ELF32 only; MIPS64 and n64 remain unsupported.";
  if (metadata.type !== 2 && metadata.type !== 1)
    return "This Ghidra MIPS lane supports ET_EXEC and bounded modern-record ET_REL; shared images and PSP PRX need separate load verification.";
  if ((metadata.flags & 0x0f000000) !== 0)
    return "MIPS16, microMIPS and other ASE encodings are outside this standard-instruction MIPS lane.";
  if ((metadata.flags & 0x00ff0000) !== 0)
    return "Machine-specific MIPS variants, including PSP Allegrex, need a separately supported processor profile.";
  const legacy = isGhidraMipsLegacyTarget(target);
  const older = isGhidraMipsOlderTarget(target);
  if ((metadata.flags & 0xf0000000) !== 0x70000000 && !legacy && !older)
    return "This Ghidra MIPS lane requires EF_MIPS_ARCH_32R2; other ISA revisions need separate verification.";
  if (
    ((metadata.flags & 0x0000f000) !== 0x00001000 && !legacy) ||
    (metadata.flags & 0x20) !== 0
  )
    return "This Ghidra MIPS lane requires an explicit o32 ABI; unspecified, n32 and EABI targets remain unsupported.";
  if ((metadata.flags & 0x00000200) !== 0)
    return "EF_MIPS_FP64 requires separate verification of 64-bit floating-point register semantics in this Ghidra lane.";
  if ((metadata.flags & 0x00000400) !== 0)
    return "EF_MIPS_NAN2008 requires separate verification of NaN encoding semantics in this Ghidra lane.";
  const gnuReason = ghidraMipsGnuUnsupportedReason(metadata);
  if (gnuReason !== null) return gnuReason;
  const abi = metadata.abiFlags;
  if (metadata.type === 1 && (abi === null || abi === undefined))
    return "MIPS ET_REL requires an inspected modern ABI-flags record; GNU declarations or an absent/uninspected record do not supply a relocatable ABI convention.";
  if (abi === null)
    return recordlessReason(metadata, legacy ? "assumed-o32" : "declared-o32");
  if (abi === undefined)
    return [
      "This Ghidra MIPS lane requires an inspected ABI flags record; header flags alone do not establish the floating-point ABI.",
      ...(metadata.limitations ?? []),
    ].join(" ");
  if (abi.version !== 0)
    return "This Ghidra MIPS lane requires ABI flags version 0; newer record semantics are unsupported.";
  if (older) {
    const mips1 = (metadata.flags & 0xf0000000) === 0;
    if (
      abi.isaLevel !== (mips1 ? 1 : 32) ||
      abi.isaRevision !== (mips1 ? 0 : 1)
    )
      return "Older MIPS ABI flags must agree exactly with the declared MIPS-I or MIPS32r1 ISA.";
    if (abi.fpAbi !== 1 && (mips1 || abi.fpAbi !== 5))
      return "Older explicit-ABI MIPS supports double precision and, for MIPS32r1, FPXX only; MIPS-I FPXX and older soft-float need separate qualification.";
    const reason = boundedDeclarationsUnsupportedReason(
      metadata,
      "older explicit-ABI",
      (metadata.flags & 0xf0000000) | 0x1001,
    );
    if (reason !== null) return reason;
  } else if (abi.isaLevel !== 32 || abi.isaRevision !== 2)
    return "MIPS ABI flags must agree with the declared MIPS32r2 ISA.";
  if (abi.gprSize !== 1 || abi.cpr2Size !== 0)
    return "This Ghidra MIPS lane requires 32-bit GPRs and no CPR2; other register modes need separate verification.";
  const hardFloat = abi.cpr1Size === 1 && (abi.fpAbi === 1 || abi.fpAbi === 5);
  const softFloat = abi.cpr1Size === 0 && abi.fpAbi === 3;
  if (!hardFloat && !softFloat)
    return "This Ghidra MIPS lane requires double/FPXX with 32-bit CPR1 or soft-float without CPR1; single/FP64, unspecified and conflicting register modes need separate verification.";
  if (abi.isaExtension !== 0 || abi.ases !== 0)
    return "MIPS ABI flags declare an ISA extension or ASE outside this standard-instruction lane.";
  if ((abi.flags1 & ~1) !== 0 || abi.flags2 !== 0)
    return "MIPS ABI flags contain unsupported general flags.";
  if (metadata.type === 1) {
    const reason = boundedDeclarationsUnsupportedReason(
      metadata,
      "relocatable",
      0x70001001,
    );
    if (reason !== null) return reason;
  }
  return softFloat ? softFloatUnsupportedReason(metadata) : null;
};

/** Commit source ELF interpretation without confusing target ISA with host CPU. */
export const ghidraMipsProfileParameters = (
  target: BinaryTarget,
): Readonly<Record<string, JsonValue>> => {
  if (
    target.kind !== "executable" ||
    target.architecture !== "mips" ||
    target.mips === undefined
  )
    return {};
  const abi = target.mips.abiFlags;
  return {
    mips_elf: {
      elf_class: target.mips.elfClass,
      byte_order: target.mips.byteOrder,
      type: target.mips.type,
      flags: target.mips.flags,
      ...(isGhidraMipsLegacyTarget(target) ||
      isGhidraMipsRelocatableTarget(target) ||
      isGhidraMipsOlderTarget(target)
        ? {
            identification:
              target.mips.identification === undefined
                ? "not-inspected"
                : {
                    os_abi: target.mips.identification.osAbi,
                    abi_version: target.mips.identification.abiVersion,
                  },
          }
        : {}),
      ...(target.mips.limitations === undefined
        ? {}
        : { abi_flags_limitations: [...target.mips.limitations] }),
      abi_flags:
        abi === undefined || abi === null
          ? null
          : {
              version: abi.version,
              isa_level: abi.isaLevel,
              isa_revision: abi.isaRevision,
              gpr_size: abi.gprSize,
              cpr1_size: abi.cpr1Size,
              cpr2_size: abi.cpr2Size,
              fp_abi: abi.fpAbi,
              isa_extension: abi.isaExtension,
              ases: abi.ases,
              flags1: abi.flags1,
              flags2: abi.flags2,
            },
    },
    mips_gnu_attributes: target.mips.gnuAttributes ?? "not-inspected",
    mips_support_lane: isGhidraMipsRelocatableTarget(target)
      ? isGhidraMipsSoftFloatTarget(target)
        ? "elf32-rel-o32-arch32r2-soft-private-v1"
        : "elf32-rel-o32-arch32r2-standard-v1"
      : isGhidraMipsOlderTarget(target)
        ? "elf32-exec-older-explicit-o32-hard-v1"
        : isGhidraMipsLegacyTarget(target)
          ? "elf32-exec-legacy-assumed-o32-v1"
          : isGhidraMipsSoftFloatTarget(target)
            ? "elf32-exec-o32-arch32r2-soft-private-v1"
            : isGhidraMipsGnuTarget(target)
              ? "elf32-exec-o32-arch32r2-gnu-hard-float-v1"
              : "elf32-exec-o32-arch32r2-standard-v3",
    ...(isGhidraMipsSoftFloatTarget(target) &&
    !isGhidraMipsRelocatableTarget(target)
      ? { mips_abi_basis: "explicit-o32-abi-flags-soft-v1" }
      : {}),
    ...(isGhidraMipsLegacyTarget(target)
      ? { mips_abi_basis: "inferred-o32-elf32-exec-assumption-v1" }
      : {}),
    ...(isGhidraMipsOlderTarget(target)
      ? { mips_abi_basis: "explicit-o32-older-abi-flags-v1" }
      : {}),
    ...(isGhidraMipsGnuTarget(target)
      ? { mips_abi_basis: "explicit-o32-gnu-file-fp-v1" }
      : {}),
    ...(isGhidraMipsRelocatableTarget(target)
      ? {
          mips_abi_basis: "explicit-o32-abi-flags-relocatable-v1",
          mips_relocation_addresses:
            "provider-assigned-analysis-coordinates-v1",
        }
      : {}),
  };
};

/** A generic decoder pin is an analysis convention, not a strict ISA validator. */
export const ghidraMipsOlderLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  isGhidraMipsOlderTarget(target) &&
  target.architecture === "mips" &&
  ghidraMipsUnsupportedReason(target) === null
    ? {
        languageId: `MIPS:${target.mips.byteOrder === "little" ? "LE" : "BE"}:32:default`,
        compilerSpecId: "default",
      }
    : undefined;

export const ghidraMipsOlderLimitations = (
  target: BinaryTarget,
): readonly string[] =>
  !isGhidraMipsOlderTarget(target)
    ? []
    : [
        "Older explicit-ABI MIPS ELF: original MIPS-I or MIPS32r1 header and modern o32 ABI declarations select the endian-matched generic MIPS32/default analysis convention. The generic decoder accepts an ISA superset; decoding does not prove complete instruction, load-delay or hardware conformance, original compiler identity or complete source prototypes.",
        "The qualified FPXX model uses paired 32-bit floating-point registers as an analysis convention; FPXX does not measure actual FPR width or runtime hardware state. ET_EXEC does not establish static linkage. Dynamic dependencies, GP/T9 runtime state, external definitions, boot behavior and devices remain uninspected; no target code is executed.",
        ...ghidraMipsGnuLimitations(target),
      ];

/** Both hard/FPXX and private soft conventions bind to the ET_REL declarations. */
export const ghidraMipsRelocatableLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  isGhidraMipsRelocatableTarget(target) &&
  target.architecture === "mips" &&
  ghidraMipsUnsupportedReason(target) === null
    ? isGhidraMipsSoftFloatTarget(target)
      ? ghidraMipsSoftFloatLanguage(target.mips.byteOrder)
      : {
          languageId: `MIPS:${target.mips.byteOrder === "little" ? "LE" : "BE"}:32:default`,
          compilerSpecId: "default",
        }
    : undefined;

export const ghidraMipsRelocatableLimitations = (
  target: BinaryTarget,
): readonly string[] =>
  !isGhidraMipsRelocatableTarget(target)
    ? []
    : [
        "Relocatable MIPS ELF: Ghidra places sections and applies relocations in a private analysis program. Returned addresses are provider-assigned analysis coordinates, not runtime addresses or a recovered linker/kernel load layout. Original source file bytes remain unchanged on disk; relocated memory and modified FileBytes observations are separate.",
        "Undefined external code/data symbols use analysis placeholders, not resolved runtime bindings. inspect_native_load_image retains original and loaded relocation bytes and provider status. A PARTIAL HI16 can be deferred or unresolved and does not prove a matching LO16 applied; table status alone does not establish relocation success. Unsupported, failed and unresolved relocations require inspection of the original addends, loaded words and loader diagnostics. Synthetic GOT/GP state is an analysis artifact.",
        "The compiler model does not recover original compiler identity, complete prototypes or hardware/ISA conformance. FPXX permits 32- or 64-bit FPRs; source declarations are not measurements of hardware state. No object code, external function, boot path or device is executed.",
        ...(isGhidraMipsSoftFloatTarget(target)
          ? ghidraMipsSoftLimitations(target)
          : ghidraMipsGnuLimitations(target)),
      ];

/** Pin an analysis convention without inventing absent source ABI declarations. */
export const ghidraMipsLegacyLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  isGhidraMipsLegacyTarget(target) &&
  target.architecture === "mips" &&
  ghidraMipsUnsupportedReason(target) === null
    ? {
        languageId: `MIPS:${target.mips.byteOrder === "little" ? "LE" : "BE"}:32:default`,
        compilerSpecId: "default",
      }
    : undefined;

export const ghidraMipsLegacyLimitations = (
  target: BinaryTarget,
): readonly string[] =>
  !isGhidraMipsLegacyTarget(target)
    ? []
    : [
        "The recordless legacy ELF32 ET_EXEC header does not declare an ABI. REA+ assumes o32 solely to select the pinned endian-matched generic MIPS32/default analysis convention; this is not a recovered or declared source ABI. No modern ABI-flags record is manufactured.",
        "Only captured EI_OSABI/EI_ABIVERSION zero is qualified for this legacy convention. Absent or no-floating-point GNU declarations do not establish the original floating-point calling convention or register width. GNU double/FPXX declarations constrain that source fact only; FPXX still permits 32- or 64-bit FPRs. The stock pin does not recover original compiler identity or complete prototypes, or prove ISA/hardware conformance.",
        "ET_EXEC alone does not establish static linkage. Dynamic dependencies, GP/T9 runtime state, external callees, boot behavior and devices remain uninspected; no target code is executed.",
        ...ghidraMipsGnuLimitations(target),
      ];

/** The GNU-backed lane chooses a deterministic stock analysis convention. */
export const ghidraMipsGnuLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  isGhidraMipsGnuTarget(target) &&
  target.architecture === "mips" &&
  ghidraMipsUnsupportedReason(target) === null
    ? {
        languageId: `MIPS:${target.mips.byteOrder === "little" ? "LE" : "BE"}:32:default`,
        compilerSpecId: "default",
      }
    : undefined;

export const ghidraMipsGnuLimitations = (
  target: BinaryTarget,
): readonly string[] => {
  if (target.kind !== "executable" || target.architecture !== "mips") return [];
  const declarations = gnuDeclarations(target.mips);
  return [
    ...(isGhidraMipsGnuTarget(target)
      ? [
          "The recordless MIPS lane uses the header's explicit o32 and GNU file floating-point declarations, with a pinned endian-matched generic MIPS32/default compiler analysis convention. It does not infer a modern ABI-flags record or original compiler identity.",
          ...(declarations.ok && declarations.value.fpAbi === "5"
            ? [
                "GNU FPXX permits 32- or 64-bit floating-point registers and does not declare their actual width. The pinned 32-bit paired-register model is an analysis convention, not measured hardware state; complete FP semantics and original prototypes remain unqualified.",
              ]
            : []),
          "MIPS ET_EXEC does not establish static linkage. Dynamic dependencies, runtime GP/T9 state, external calls, boot behavior and devices remain uninspected; no target code is executed.",
        ]
      : []),
    ...(target.mips.gnuAttributes === undefined
      ? []
      : [
          "Typed GNU attribute sources preserve exact bytes, unknowns, duplicates and measured table/source coverage. GNU comprehension is not inferred from RISC-V mandatory-tag rules; opaque or conflicting declared compatibility remains unqualified.",
          ...target.mips.gnuAttributes.limitations,
        ]),
  ];
};

/** The modern soft-float record selects the integer-register compiler convention. */
export const ghidraMipsSoftLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  isGhidraMipsSoftFloatTarget(target) &&
  target.architecture === "mips" &&
  ghidraMipsUnsupportedReason(target) === null
    ? ghidraMipsSoftFloatLanguage(target.mips.byteOrder)
    : undefined;

export const ghidraMipsSoftLimitations = (
  target: BinaryTarget,
): readonly string[] =>
  !isGhidraMipsSoftFloatTarget(target)
    ? []
    : [
        "MIPS soft-float o32 uses a private data-only module with source-bound stock decoder/processor resources and an integer-register compiler model before analysis. Its generated compiler specification removes floating-only storage entries and rules while retaining stock integer, endian and stack conventions. Installed Ghidra files are unchanged.",
        "The soft-float ABI record declares no CPR1 register usage. The selected model is an analysis convention, not recovered original compiler identity, complete source prototypes or proof of instruction/hardware conformance. Untyped input can remain untyped.",
        isGhidraMipsRelocatableTarget(target)
          ? "ET_REL imports preserve unknown runtime placement, external definitions and GP/T9 state; the analysis convention does not execute target code or bind runtime services."
          : "ET_EXEC alone does not establish static linkage. Dynamic dependencies, GP/T9 runtime state, external callees, boot behavior and devices remain uninspected; no target code is executed.",
        ...ghidraMipsGnuLimitations(target),
      ];
