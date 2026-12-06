import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { z } from "zod";

import {
  AnalysisCancelledError,
  AnalysisCapabilityUnavailableError,
} from "../domain/analysisErrorCore.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { canonicalJson } from "../domain/comparisonSemantics.js";
import { err, ok, type Result } from "../domain/result.js";
import type { GhidraInstallationInspection } from "./GhidraInstallation.js";
import {
  ghidraCompilerResourceDigest as digest,
  readQualifiedGhidraCompilerResource,
  snapshotGhidraCompilerDataModule,
} from "./GhidraSoftFloatResource.js";

/** A distinct private language prevents the installed gcc/FP convention being relabeled. */
export const GHIDRA_RV32_SOFT_FLOAT_LANGUAGE = {
  languageId: "RISCV:LE:32:REA-ilp32",
  compilerSpecId: "rea-ilp32",
} as const;

const LANGUAGE_DIRECTORY = "Ghidra/Processors/RISCV/data/languages";
// Exact resources qualified from stock Ghidra 12.1.4. Sizes bound reads before
// allocation; new or modified installations need separate resource qualification.
const SOURCES = {
  language_definitions: {
    relative_path: `${LANGUAGE_DIRECTORY}/riscv.ldefs`,
    bytes: 1349,
    sha256: "6e1b6162ff20232fe715f1895a0e801e01cc7e89e3c9b2327e1667786efba46f",
  },
  decoder: {
    relative_path: `${LANGUAGE_DIRECTORY}/riscv.ilp32d.sla`,
    bytes: 77164,
    sha256: "1344c5d0875db3602a9d2a2752bf4d58d1fc6b495386465bb6a8bde29e5b4d6a",
  },
  processor: {
    relative_path: `${LANGUAGE_DIRECTORY}/RV32.pspec`,
    bytes: 29519,
    sha256: "12a651eaf6d4fa26391716362a747fa32b544f6cc0f918530c1e370f3e042890",
  },
  compiler: {
    relative_path: `${LANGUAGE_DIRECTORY}/riscv32.cspec`,
    bytes: 3597,
    sha256: "a1474ad5d4c8b263e91bad970b122ad4a0e10c8d895c8a105f4ce486253f7a4d",
  },
} as const;

const DEFINITIONS = `<?xml version="1.0" encoding="UTF-8"?>
<language_definitions>
  <language processor="RISCV" endian="little" size="32" variant="REA-ilp32" version="1.4" slafile="rea-rv32-ilp32.sla" processorspec="rea-rv32-ilp32.pspec" id="RISCV:LE:32:REA-ilp32">
    <description>REA+ RV32 integer-register analysis convention</description>
    <compiler name="REA+ ILP32 analysis convention" spec="rea-rv32-ilp32.cspec" id="rea-ilp32"/>
  </language>
</language_definitions>
`;
// Ghidra's module discovery accepts its ordinary empty processor manifest.
const MANIFEST = "";
const GENERATED = {
  language_definitions: {
    relative_path: "data/languages/rea-rv32-ilp32.ldefs",
    bytes: Buffer.byteLength(DEFINITIONS),
    sha256: digest(DEFINITIONS),
  },
  manifest: {
    relative_path: "Module.manifest",
    bytes: 0,
    sha256: digest(MANIFEST),
  },
} as const;
const CONTENT = {
  id: "rea-riscv32-ilp32",
  policy: "owned-readonly-decoder-module-stock12.1.4-v1",
  ghidra_version: "12.1.4",
  language_id: GHIDRA_RV32_SOFT_FLOAT_LANGUAGE.languageId,
  compiler_spec_id: GHIDRA_RV32_SOFT_FLOAT_LANGUAGE.compilerSpecId,
  sources: SOURCES,
  generated_files: GENERATED,
} as const;
const CONTENT_DIGEST = digest(
  canonicalJson(CONTENT, "RISC-V soft-float module"),
);
const fileSchema = (file: {
  readonly relative_path: string;
  readonly bytes: number;
  readonly sha256: string;
}) =>
  z.strictObject({
    relative_path: z.literal(file.relative_path),
    bytes: z.literal(file.bytes),
    sha256: z.literal(file.sha256),
  });

/** Complete source and generated-data authority; no ambient extension inventory. */
export const ghidraRiscvSoftFloatModuleSchema = z.strictObject({
  id: z.literal(CONTENT.id),
  policy: z.literal(CONTENT.policy),
  installation_root: z.string().refine(isAbsolute),
  ghidra_version: z.literal(CONTENT.ghidra_version),
  language_id: z.literal(CONTENT.language_id),
  compiler_spec_id: z.literal(CONTENT.compiler_spec_id),
  sources: z.strictObject({
    language_definitions: fileSchema(SOURCES.language_definitions),
    decoder: fileSchema(SOURCES.decoder),
    processor: fileSchema(SOURCES.processor),
    compiler: fileSchema(SOURCES.compiler),
  }),
  generated_files: z.strictObject({
    language_definitions: fileSchema(GENERATED.language_definitions),
    manifest: fileSchema(GENERATED.manifest),
  }),
  sha256: z.literal(CONTENT_DIGEST),
});
export type GhidraRiscvSoftFloatModule = z.infer<
  typeof ghidraRiscvSoftFloatModuleSchema
>;

/** Resolve only the source-bound stock compiler resources, without modifying an installation. */
export const resolveGhidraRiscvSoftFloatModule = async (
  installation: GhidraInstallationInspection,
  signal?: AbortSignal,
): Promise<Result<GhidraRiscvSoftFloatModule, AnalysisError>> => {
  try {
    signal?.throwIfAborted();
    if (
      installation.status !== "available" ||
      installation.platform === "win32" ||
      installation.providerVersion !== "12.1.4"
    )
      throw new Error(
        "The initial RV32 ILP32 compiler module requires qualified POSIX Ghidra 12.1.4 resources.",
      );
    const root = await realpath(installation.installDir);
    for (const source of Object.values(SOURCES))
      await readQualifiedGhidraCompilerResource(root, source, "RISC-V", signal);
    return ok(
      ghidraRiscvSoftFloatModuleSchema.parse({
        ...CONTENT,
        installation_root: root,
        sha256: CONTENT_DIGEST,
      }),
    );
  } catch (cause: unknown) {
    if (signal?.aborted)
      return err(
        new AnalysisCancelledError("resolve_analysis_profile", { cause }),
      );
    const reason = `RISCV_SOFT_FLOAT_MODULE_UNAVAILABLE: ${cause instanceof Error ? cause.message : String(cause)}`;
    return err(
      new AnalysisCapabilityUnavailableError(
        "ghidra",
        "resolve_analysis_profile",
        reason,
        { cause, userMessage: reason },
      ),
    );
  }
};

/** Materialize one data-only module; the caller's private runtime retains all cleanup authority. */
export const snapshotGhidraRiscvSoftFloatModule = async (
  input: GhidraRiscvSoftFloatModule,
  runtimeRoot: string,
  signal?: AbortSignal,
): Promise<string> => {
  const committed = ghidraRiscvSoftFloatModuleSchema.parse(input);
  return snapshotGhidraCompilerDataModule(
    {
      installationRoot: committed.installation_root,
      runtimeRoot,
      moduleDirectory: "riscv32-ilp32-module",
      resourceName: "RISC-V",
      sources: SOURCES,
      files: (sources) => [
        ["data/languages/rea-rv32-ilp32.sla", sources.decoder],
        ["data/languages/rea-rv32-ilp32.pspec", sources.processor],
        ["data/languages/rea-rv32-ilp32.cspec", sources.compiler],
        [GENERATED.language_definitions.relative_path, DEFINITIONS],
        [GENERATED.manifest.relative_path, MANIFEST],
      ],
    },
    signal,
  );
};
