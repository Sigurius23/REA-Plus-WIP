import { parseRiscvIsaDeclaration } from "../domain/riscvIsaDeclaration.js";
import type { RiscvElfMetadata } from "../domain/binaryTargetTypes.js";
import { GHIDRA_RV32_SOFT_FLOAT_LANGUAGE } from "./GhidraRiscvSoftFloat.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { JsonValue } from "../domain/jsonValue.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";

const EF_RISCV_RVC = 0x0001;
const EF_RISCV_FLOAT_ABI = 0x0006;
const EF_RISCV_FLOAT_ABI_DOUBLE = 0x0004;

/** The first qualified integer-only calling-convention lane is RV32 ILP32. */
export const isGhidraRv32SoftFloatTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  target.architecture === "riscv" &&
  target.riscv.elfClass === 32 &&
  (target.riscv.flags & EF_RISCV_FLOAT_ABI) === 0;
const EF_RISCV_RVE = 0x0008;
const EF_RISCV_TSO = 0x0010;
const DECLARED_FLAGS = EF_RISCV_RVC | EF_RISCV_FLOAT_ABI;

/** Attribute compatibility is separate from lossless source parsing and coverage. */
const attributeUnsupportedReason = (
  metadata: RiscvElfMetadata,
): string | null => {
  const inspection = metadata.attributes;
  if (inspection === undefined) return null;
  const values = new Map<string, string>();
  for (const source of inspection.sources) {
    if (
      source.sectionFlags !== undefined &&
      (BigInt(source.sectionFlags) & 0x800n) !== 0n
    )
      return `RISC-V attribute source at ${source.fileOffset} declares SHF_COMPRESSED; physical bytes are retained, but decoded declarations require separately qualified decompression.`;
    if (source.formatVersion !== null && source.formatVersion !== 0x41)
      return `RISC-V attribute format version ${source.formatVersion} is preserved but not qualified for this analysis profile.`;
    const malformed = source.issues.find((issue) => issue.kind === "malformed");
    if (malformed !== undefined)
      return `RISC-V attribute source at ${source.fileOffset} is malformed: ${malformed.reason}`;
    for (const vendor of source.vendors) {
      if (vendor.name.ascii !== "riscv") continue;
      for (const scope of vendor.subsections) {
        if (scope.attributes === null)
          return `RISC-V scope tag ${scope.tag.unsignedDecimal ?? "outside uint64"} is preserved but has no qualified whole-file ABI interpretation.`;
        for (const attribute of scope.attributes) {
          const tag = attribute.tag.unsignedDecimal;
          if (attribute.name === null && attribute.mandatory)
            return `RISC-V mandatory attribute tag ${tag ?? "outside uint64"} requires separate compatibility qualification.`;
          if (attribute.name === null) continue;
          const value =
            attribute.value.kind === "string"
              ? attribute.value.ascii
              : attribute.value.unsignedDecimal;
          if (tag === null || value === null)
            return `Known RISC-V attribute ${attribute.name} has an unqualified raw value; original bytes remain bound.`;
          const prior = values.get(tag);
          if (prior !== undefined && prior !== value)
            return `Conflicting RISC-V attribute ${attribute.name} declarations are preserved; this profile does not merge them.`;
          values.set(tag, value);
          if (tag === "4" && value !== "16")
            return `RISC-V stack alignment ${value} does not match the qualified 16-byte integer/double-float convention.`;
          if (tag === "6" && value !== "0" && value !== "1")
            return `RISC-V unaligned-access declaration ${value} is outside the defined 0/1 interpretations.`;
          if (tag === "14" && !["0", "1", "2", "3"].includes(value))
            return `RISC-V atomic ABI declaration ${value} requires separate qualification.`;
          if (tag === "16" && value !== "0" && value !== "1")
            return `RISC-V x3/gp usage ${value} differs from the qualified fixed/global-pointer compiler convention.`;
          if (tag !== "5") continue;
          const isa = parseRiscvIsaDeclaration(value);
          if (!isa.ok) return isa.error;
          if (isa.value.xlen !== metadata.elfClass)
            return `RISC-V declared XLEN ${isa.value.xlen} conflicts with ELF${metadata.elfClass}; experimental RV64ILP32 is not qualified.`;
          if (isa.value.base === "e")
            return "RISC-V E-base attributes declare a 16-register convention outside this profile.";
          if (isa.value.floatingInIntegerRegisters)
            return "RISC-V Zfinx-family instruction register semantics are not qualified by the stock floating-register decoder.";
          if (isa.value.totalStoreOrder)
            return "RISC-V Ztso attributes require a separately qualified memory-model profile.";
          if (
            (metadata.flags & EF_RISCV_FLOAT_ABI) ===
              EF_RISCV_FLOAT_ABI_DOUBLE &&
            !isa.value.doublePrecision
          )
            return "RISC-V double-float ABI conflicts with the explicit ISA declaration lacking D.";
          if ((metadata.flags & EF_RISCV_RVC) !== 0 && !isa.value.compressed)
            return "EF_RISCV_RVC conflicts with the explicit ISA declaration lacking C or Zca.";
        }
      }
    }
  }
  return null;
};

/** Header admission selects an analysis convention, not a complete target ISA. */
export const ghidraRiscvUnsupportedReason = (
  target: BinaryTarget,
): string | null => {
  if (target.kind !== "executable" || target.architecture !== "riscv")
    return null;
  const metadata = target.riscv;
  if (target.format !== "elf" || metadata === undefined)
    return "RISC-V analysis requires ELF header metadata; a family name alone does not select an ISA or ABI.";
  if (metadata.byteOrder !== "little")
    return "This Ghidra RISC-V lane supports little-endian images only; Ghidra 12.1.4 ships no big-endian RISC-V language.";
  if (metadata.elfClass !== 32 && metadata.elfClass !== 64)
    return "This Ghidra RISC-V lane requires ELF32 or ELF64; the class selects the pinned generic language.";
  if ((metadata.flags & EF_RISCV_RVE) !== 0)
    return "EF_RISCV_RVE declares the embedded 16-register ABI (x0-x15), which requires a separate processor and compiler profile.";
  if ((metadata.flags & EF_RISCV_TSO) !== 0)
    return "EF_RISCV_TSO declares the total-store-order memory model, which is outside this baseline Ghidra RISC-V lane.";
  if (metadata.type !== 2)
    return `This Ghidra RISC-V lane supports fixed-address ET_EXEC only; e_type ${metadata.type} requires separate load verification. ET_EXEC alone does not establish static linkage.`;
  if (
    (metadata.flags & EF_RISCV_FLOAT_ABI) !== EF_RISCV_FLOAT_ABI_DOUBLE &&
    !isGhidraRv32SoftFloatTarget(target)
  )
    return "This Ghidra RISC-V lane admits the double-float ABI or RV32 soft-float ILP32 only; RV64 soft-, single- and quad-float ABIs require separate calling-convention verification.";
  const unsupportedFlags = (metadata.flags & ~DECLARED_FLAGS) >>> 0;
  if (unsupportedFlags !== 0)
    return `RISC-V e_flags declares bits outside this Ghidra lane (0x${unsupportedFlags.toString(16)}); newer, nonstandard and reserved declarations are not assumed compatible.`;
  if (
    isGhidraRv32SoftFloatTarget(target) &&
    metadata.attributes?.tables.some(
      (table) => table.declared === null || table.examined !== table.declared,
    )
  )
    return "The private RV32 soft-float lane requires complete examined ELF header-table coverage; partial metadata is retained, but partial-table deep imports are not qualified.";
  return attributeUnsupportedReason(metadata);
};

/** Avoid the ELF loader's ambiguous RV32 default/AndeStar variant selection. */
export const ghidraRiscvLanguageOverride = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  target.kind === "executable" &&
  target.architecture === "riscv" &&
  ghidraRiscvUnsupportedReason(target) === null
    ? isGhidraRv32SoftFloatTarget(target)
      ? GHIDRA_RV32_SOFT_FLOAT_LANGUAGE
      : {
          languageId: `RISCV:LE:${target.riscv.elfClass}:default`,
          compilerSpecId: "gcc",
        }
    : undefined;

/** Preserve ELF declarations and uninspected sources in the profile identity. */
export const ghidraRiscvProfileParameters = (
  target: BinaryTarget,
): Readonly<Record<string, JsonValue>> => {
  if (
    target.kind !== "executable" ||
    target.architecture !== "riscv" ||
    target.riscv === undefined
  )
    return {};
  return {
    riscv_elf: {
      elf_class: target.riscv.elfClass,
      byte_order: target.riscv.byteOrder,
      type: target.riscv.type,
      flags: target.riscv.flags,
      float_abi_double:
        (target.riscv.flags & EF_RISCV_FLOAT_ABI) === EF_RISCV_FLOAT_ABI_DOUBLE,
      rvc_declared: (target.riscv.flags & EF_RISCV_RVC) !== 0,
      rve_declared: (target.riscv.flags & EF_RISCV_RVE) !== 0,
      tso_declared: (target.riscv.flags & EF_RISCV_TSO) !== 0,
    },
    riscv_isa_attributes: target.riscv.attributes ?? "not-inspected",
    riscv_linkage: "not-inspected",
    ...(ghidraRiscvUnsupportedReason(target) === null
      ? {
          riscv_support_lane: isGhidraRv32SoftFloatTarget(target)
            ? "elf32-exec-le-soft-float-private-ilp32-v1"
            : `elf${target.riscv.elfClass}-exec-le-double-float-generic-v1`,
        }
      : {}),
  };
};

/** Admission leaves ISA extension, decoder coverage and dynamic linkage unknown. */
export const ghidraRiscvLimitations = (
  target: BinaryTarget,
): readonly string[] => {
  const language = ghidraRiscvLanguageOverride(target);
  if (language === undefined) return [];
  return [
    ...(isGhidraRv32SoftFloatTarget(target)
      ? [
          "RISC-V ELF32 soft-float: the private data-only Ghidra module uses source-bound stock decoder/processor resources and the installed integer-only compiler model. ILP32 integer-register argument/return rules are an analysis convention, not recovered original compiler identity. Soft-float ABI does not imply absence of floating-point instructions or hardware.",
        ]
      : [
          `RISC-V ELF: REA pins Ghidra's generic \`${language.languageId}\` language and \`gcc\` compiler specification. Its stock double-float ABI is an analysis convention consistent with the header declaration, not evidence of the original compiler.`,
        ]),
    ...(target.kind === "executable" &&
    target.architecture === "riscv" &&
    target.riscv.attributes !== undefined
      ? [
          "Typed RISC-V ELF section and program attribute sources are inspected with measured table/source coverage; raw declarations, unknown values and conflicts are preserved. Missing or partial sources remain unknown. ISA versions, extension ordering/dependencies, mapping-symbol ISA overrides and provider instruction/p-code coverage are not established by this metadata inspection.",
          ...target.riscv.attributes.limitations,
        ]
      : [
          "RISC-V `.riscv.attributes` is not inspected in this header-only observation: the target's complete ISA and extensions remain unknown.",
        ]),
    "The generic decoder is a superset; a decoded instruction name does not establish implemented p-code or complete instruction semantics. Attribute declarations do not establish actual hardware, runtime state or original compiler identity.",
    "RISC-V admission reads `e_type` only: ET_EXEC does not establish static linkage. Program headers (`PT_INTERP`) and dynamic dependencies are not inspected by this lane.",
  ];
};
