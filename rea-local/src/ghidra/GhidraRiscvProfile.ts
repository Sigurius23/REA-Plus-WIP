import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { JsonValue } from "../domain/jsonValue.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";

const EF_RISCV_RVC = 0x0001;
const EF_RISCV_FLOAT_ABI = 0x0006;
const EF_RISCV_FLOAT_ABI_DOUBLE = 0x0004;
const EF_RISCV_RVE = 0x0008;
const EF_RISCV_TSO = 0x0010;
const DECLARED_FLAGS = EF_RISCV_RVC | EF_RISCV_FLOAT_ABI;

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
  if ((metadata.flags & EF_RISCV_FLOAT_ABI) !== EF_RISCV_FLOAT_ABI_DOUBLE)
    return "This Ghidra RISC-V lane requires EF_RISCV_FLOAT_ABI_DOUBLE; soft-, single- and quad-float ABIs require separate calling-convention verification.";
  const unsupportedFlags = (metadata.flags & ~DECLARED_FLAGS) >>> 0;
  if (unsupportedFlags !== 0)
    return `RISC-V e_flags declares bits outside this Ghidra lane (0x${unsupportedFlags.toString(16)}); newer, nonstandard and reserved declarations are not assumed compatible.`;
  return null;
};

/** Avoid the ELF loader's ambiguous RV32 default/AndeStar variant selection. */
export const ghidraRiscvLanguageOverride = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  target.kind === "executable" &&
  target.architecture === "riscv" &&
  ghidraRiscvUnsupportedReason(target) === null
    ? {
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
    riscv_isa_attributes: "not-inspected",
    riscv_linkage: "not-inspected",
    ...(ghidraRiscvUnsupportedReason(target) === null
      ? {
          riscv_support_lane: `elf${target.riscv.elfClass}-exec-le-double-float-generic-v1`,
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
    `RISC-V ELF: REA pins Ghidra's generic \`${language.languageId}\` language and \`gcc\` compiler specification. Its stock double-float ABI is an analysis convention consistent with the header declaration, not evidence of the original compiler.`,
    "RISC-V `.riscv.attributes` is not inspected: the target's complete ISA and extensions remain unknown. The generic decoder is a superset; a decoded instruction name does not establish implemented p-code or complete instruction semantics.",
    "RISC-V admission reads `e_type` only: ET_EXEC does not establish static linkage. Program headers (`PT_INTERP`) and dynamic dependencies are not inspected by this lane.",
  ];
};
