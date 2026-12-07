import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import type { JsonValue } from "../domain/jsonValue.js";
import {
  ghidraMipsUnsupportedReason,
  isGhidraMipsSoftFloatTarget,
  ghidraMipsSoftLanguage,
  ghidraMipsSoftLimitations,
  isGhidraMipsGnuTarget,
  ghidraMipsGnuLanguage,
  ghidraMipsGnuLimitations,
  ghidraMipsProfileParameters,
  isGhidraMipsLegacyTarget,
  ghidraMipsLegacyLanguage,
  ghidraMipsLegacyLimitations,
  isGhidraMipsRelocatableTarget,
  ghidraMipsRelocatableLanguage,
  ghidraMipsRelocatableLimitations,
  isGhidraMipsOlderTarget,
  ghidraMipsOlderLanguage,
  ghidraMipsOlderLimitations,
} from "./GhidraMipsProfile.js";
import {
  ghidraPspUnsupportedReason,
  isGhidraPspTarget,
} from "./GhidraPspProfile.js";
import {
  ghidraRiscvUnsupportedReason,
  ghidraRiscvLanguageOverride,
  ghidraRiscvProfileParameters,
  ghidraRiscvLimitations,
} from "./GhidraRiscvProfile.js";
import {
  ghidraPowerPcUnsupportedReason,
  ghidraPowerPcLanguage,
  ghidraPowerPcProfileParameters,
  ghidraPowerPcLimitations,
} from "./GhidraPowerPcProfile.js";

/** Route processor declarations to their qualified interpretation owner. */
export const ghidraProcessorUnsupportedReason = (
  target: BinaryTarget,
): string | null => {
  if (target.kind !== "executable" || target.format === "gamecube-dol")
    return null;
  if (target.architecture === "riscv")
    return ghidraRiscvUnsupportedReason(target);
  if (target.architecture === "powerpc")
    return ghidraPowerPcUnsupportedReason(target);
  if (isGhidraPspTarget(target)) return ghidraPspUnsupportedReason(target);
  return ghidraMipsUnsupportedReason(target);
};

/** Recognition remains separate from admission, including refused ELF flags. */
export const isGhidraHeaderPinnedElfTarget = (target: BinaryTarget): boolean =>
  target.kind === "executable" &&
  target.format === "elf" &&
  (target.architecture === "riscv" ||
    target.architecture === "powerpc" ||
    isGhidraMipsGnuTarget(target) ||
    isGhidraMipsLegacyTarget(target) ||
    isGhidraMipsRelocatableTarget(target) ||
    isGhidraMipsOlderTarget(target) ||
    isGhidraMipsSoftFloatTarget(target));

const HEADER_PINNED_SELECTIONS = [
  "riscv-elf-header-v1",
  "powerpc-elf-header-v1",
  "mips-gnu-elf-declarations-v1",
  "mips-legacy-elf-assumption-v1",
  "mips-relocatable-elf-declarations-v1",
  "mips-older-elf-declarations-v1",
  "mips-soft-float-elf-declarations-v1",
] as const;

/** A committed pin still needs validation when its current target is not pinned. */
export const isGhidraHeaderPinnedElfSelection = (
  value: JsonValue | undefined,
): boolean => HEADER_PINNED_SELECTIONS.some((selection) => selection === value);

interface GhidraHeaderPinnedElfProfile {
  readonly languageSelection: (typeof HEADER_PINNED_SELECTIONS)[number];
  readonly language: Readonly<Required<GhidraLanguageOverride>>;
  readonly parameters: Readonly<Record<string, JsonValue>>;
  readonly limitations: readonly string[];
}

/** One effective-language owner for the qualified header-pinned ELF families. */
export const ghidraHeaderPinnedElfProfile = (
  target: BinaryTarget,
): GhidraHeaderPinnedElfProfile | undefined => {
  if (target.kind !== "executable" || target.format !== "elf") return undefined;
  if (isGhidraMipsOlderTarget(target)) {
    const language = ghidraMipsOlderLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "mips-older-elf-declarations-v1",
          language,
          parameters: ghidraMipsProfileParameters(target),
          limitations: ghidraMipsOlderLimitations(target),
        };
  }
  if (isGhidraMipsRelocatableTarget(target)) {
    const language = ghidraMipsRelocatableLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "mips-relocatable-elf-declarations-v1",
          language,
          parameters: ghidraMipsProfileParameters(target),
          limitations: ghidraMipsRelocatableLimitations(target),
        };
  }
  if (isGhidraMipsLegacyTarget(target)) {
    const language = ghidraMipsLegacyLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "mips-legacy-elf-assumption-v1",
          language,
          parameters: ghidraMipsProfileParameters(target),
          limitations: ghidraMipsLegacyLimitations(target),
        };
  }
  if (isGhidraMipsSoftFloatTarget(target)) {
    const language = ghidraMipsSoftLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "mips-soft-float-elf-declarations-v1",
          language,
          parameters: ghidraMipsProfileParameters(target),
          limitations: ghidraMipsSoftLimitations(target),
        };
  }
  if (isGhidraMipsGnuTarget(target)) {
    const language = ghidraMipsGnuLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "mips-gnu-elf-declarations-v1",
          language,
          parameters: ghidraMipsProfileParameters(target),
          limitations: ghidraMipsGnuLimitations(target),
        };
  }
  if (target.architecture === "riscv") {
    const language = ghidraRiscvLanguageOverride(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "riscv-elf-header-v1",
          language,
          parameters: ghidraRiscvProfileParameters(target),
          limitations: ghidraRiscvLimitations(target),
        };
  }
  if (target.architecture === "powerpc") {
    const language = ghidraPowerPcLanguage(target);
    return language === undefined
      ? undefined
      : {
          languageSelection: "powerpc-elf-header-v1",
          language,
          parameters: ghidraPowerPcProfileParameters(target),
          limitations: ghidraPowerPcLimitations(target),
        };
  }
  return undefined;
};
