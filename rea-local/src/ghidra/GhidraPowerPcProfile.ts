import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { JsonValue } from "../domain/jsonValue.js";

const EF_PPC_EMB = 0x80000000;

/** Recognition preserves source facts independently of this bounded import lane. */
export const ghidraPowerPcUnsupportedReason = (
  target: BinaryTarget,
): string | null => {
  if (target.kind !== "executable" || target.architecture !== "powerpc")
    return null;
  if (target.format !== "elf")
    return "PowerPC ELF analysis requires EM_PPC ELF header metadata; other selected formats use their own qualified profiles.";
  const metadata = target.powerpc;
  if (metadata === undefined)
    return "PowerPC analysis requires EM_PPC ELF header metadata; the family name alone does not establish a processor or ABI.";
  if (metadata.elfClass !== 32)
    return "This Ghidra PowerPC lane supports ELF32 only; ELF64 and EM_PPC64 require separate verification.";
  if (metadata.byteOrder !== "big")
    return "This Ghidra PowerPC lane supports big-endian ELF32 only; little-endian inputs require a separate profile.";
  if (metadata.type !== 2)
    return `This Ghidra PowerPC lane supports fixed-address ET_EXEC only; e_type ${metadata.type} requires separate load verification. ET_EXEC alone does not establish static linkage.`;
  if ((metadata.flags & EF_PPC_EMB) !== 0)
    return "EF_PPC_EMB declares an embedded PowerPC variant outside this generic profile; its instructions and ABI require separate verification.";
  if (metadata.flags !== 0)
    return `This Ghidra PowerPC lane qualifies e_flags 0 only; relocation declarations and other bits (0x${metadata.flags.toString(16)}) require separate verification.`;
  return null;
};

/** The ELF opinion leaves the variant unspecified; choose the qualified convention. */
export const ghidraPowerPcLanguage = (
  target: BinaryTarget,
): Readonly<Required<GhidraLanguageOverride>> | undefined =>
  target.kind === "executable" &&
  target.architecture === "powerpc" &&
  ghidraPowerPcUnsupportedReason(target) === null
    ? { languageId: "PowerPC:BE:32:default", compilerSpecId: "default" }
    : undefined;

/** Raw declarations and explicit unknown sources participate in profile identity. */
export const ghidraPowerPcProfileParameters = (
  target: BinaryTarget,
): Readonly<Record<string, JsonValue>> => {
  if (
    target.kind !== "executable" ||
    target.architecture !== "powerpc" ||
    target.format !== "elf" ||
    target.powerpc === undefined
  )
    return {};
  return {
    powerpc_elf: {
      elf_class: target.powerpc.elfClass,
      byte_order: target.powerpc.byteOrder,
      type: target.powerpc.type,
      flags: target.powerpc.flags,
    },
    powerpc_isa_attributes: "not-inspected",
    powerpc_abi: "analysis-convention-not-producer-identity",
    powerpc_linkage: "not-inspected",
    ...(ghidraPowerPcUnsupportedReason(target) === null
      ? { powerpc_support_lane: "elf32-be-exec-generic-v1" }
      : {}),
  };
};

/** Preserve unresolved ISA, ABI and runtime facts with every successful observation. */
export const ghidraPowerPcLimitations = (
  target: BinaryTarget,
): readonly string[] => {
  if (ghidraPowerPcLanguage(target) === undefined) return [];
  return [
    "PowerPC ELF: REA pins `PowerPC:BE:32:default` and compiler specification `default`. Ghidra 12.1.4 describes this generic decoder as PowerPC32 big-endian with Altivec/G2; that superset does not identify the original processor or establish complete instruction/p-code semantics.",
    "PowerPC e_flags 0 does not identify the original floating-point, SysV, EABI or embedded calling convention. The stock compiler specification (r1 stack, integer r3 and floating f1 returns) is an analysis convention, not producer identity. `.gnu.attributes` and other ISA/ABI declarations are not inspected.",
    "PowerPC paired-single/Gekko, e500/SPE and other processor variants require separate qualification. Runtime values, small-data anchors, device state and external-call behavior remain unknown; no target code is executed.",
    "PowerPC admission reads `e_type` only: ET_EXEC does not establish static linkage. Program headers (`PT_INTERP`) and dynamic dependencies are not inspected by this lane.",
  ];
};
