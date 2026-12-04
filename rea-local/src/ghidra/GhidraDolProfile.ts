import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import type { DolHeader } from "../domain/gamecubeDol.js";
import type { GamecubeDolAdmission } from "../domain/gamecubeDolAdmission.js";
import { jsonValueSchema, type JsonValue } from "../domain/jsonValue.js";

/** Fixed analysis convention; it does not identify a console CPU or original ABI. */
export const GHIDRA_GAMECUBE_DOL_LANGUAGE: Readonly<
  Required<GhidraLanguageOverride>
> = {
  languageId: "PowerPC:BE:32:default",
  compilerSpecId: "default",
};

/**
 * Versioned canonical ASCII protocol consumed by the private pre-script.
 * The raw header commits unused slots/reserved bytes as well as derived ranges.
 */
export const ghidraDolSectionFile = (header: DolHeader): string =>
  [
    `plan 3 ${header.sections.length} ${header.bssGaps.length}`,
    `header ${header.rawHeaderHex}`,
    ...header.sections.map(
      (section) =>
        `section ${section.kind} ${section.index} 0x${section.fileOffset.toString(16)} 0x${section.address.toString(16)} 0x${section.size.toString(16)}`,
    ),
    ...header.bssGaps.map(
      (gap) =>
        `bss-gap 0x${gap.address.toString(16)} 0x${gap.size.toString(16)}`,
    ),
    `entry 0x${header.entryPoint.toString(16)}`,
    "",
  ].join("\n");

/** Commit caller selection, raw declarations and the qualified mapping policy. */
export const ghidraDolProfileParameters = (
  admission: GamecubeDolAdmission,
): Readonly<Record<string, JsonValue>> => ({
  gamecube_dol: jsonValueSchema.parse(admission),
  dol_import: "explicit-source-header-sections-bss-v1",
  dol_section_plan: "source-header-checked-v3",
  dol_byte_order: "big",
  dol_memory_window: { start: "0x80000000", end_exclusive: "0x81800000" },
  dol_section_permissions: "analysis-convention-text-rx-data-bss-rw",
  dol_compiler_convention: "analysis-convention-not-producer-identity",
});

export const GHIDRA_GAMECUBE_DOL_LIMITATIONS = [
  "GameCube DOL is an explicit caller-selected interpretation; no magic, filename or instruction heuristic identifies the format. Admission covers the qualified cached MEM1 window only, not Wii MEM2 or uncached aliases.",
  "The generic PowerPC:BE:32:default decoder and default compiler specification are analysis conventions. Original ABI, small-data anchors, paired-single/Gekko, e500/SPE and complete instruction/p-code semantics remain unverified.",
  "Text r-x and data/BSS rw- permissions are static analysis conventions; the DOL header does not declare hardware memory protection.",
  "BSS gaps are declared uninitialized ranges, not captured zero bytes or observed runtime state. Data sections overlapping the BSS declaration retain their original file bytes.",
  "Whole-file identity includes header, unused slots, gaps and trailing bytes; only declared used sections are mapped. Static mapping verification does not establish boot, hardware, runtime values, I/O or external-call behavior. No target code is executed.",
] as const;
