import { createHash } from "node:crypto";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";

import {
  AnalysisCancelledError,
  AnalysisCapabilityUnavailableError,
} from "../domain/analysisErrorCore.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { canonicalJson } from "../domain/comparisonSemantics.js";
import { err, ok, type Result } from "../domain/result.js";
import { OwnedFileHandle } from "../filesystem/OwnedFileHandle.js";
import {
  openRegularFile,
  RegularFileChangedError,
  sameRegularFileState,
} from "../filesystem/RegularFile.js";
import type { GhidraInstallationInspection } from "./GhidraInstallation.js";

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
type Source = (typeof SOURCES)[keyof typeof SOURCES];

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
const digest = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");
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

/** A failed close remains owned, and cannot replace a primary read failure. */
class SoftFloatResourceCloseFailure extends Error {
  constructor(
    readonly path: string,
    readonly owner: OwnedFileHandle,
    readonly outcome:
      | { readonly kind: "complete" }
      | { readonly kind: "failed"; readonly cause: unknown },
    readonly cleanupCause: unknown,
  ) {
    super(`RISC-V compiler resource close was not confirmed: ${path}`, {
      cause: outcome.kind === "failed" ? outcome.cause : cleanupCause,
    });
    this.name = "SoftFloatResourceCloseFailure";
  }
}

/** Read one exact qualified extent through its regular descriptor, including EOF/stability checks. */
const readQualifiedResource = async (
  root: string,
  source: Source,
  signal?: AbortSignal,
): Promise<Buffer> => {
  signal?.throwIfAborted();
  const path = join(root, source.relative_path);
  const file = await openRegularFile(path, { symlinks: "reject", signal });
  const owner = new OwnedFileHandle(file);
  let outcome:
    | { readonly kind: "complete"; readonly bytes: Buffer }
    | { readonly kind: "failed"; readonly cause: unknown };
  try {
    const initial = await file.stat();
    signal?.throwIfAborted();
    if (initial.size !== source.bytes)
      throw new Error(
        `RISC-V compiler resource does not match the qualified ${source.bytes}-byte extent: ${path}`,
      );
    const buffer = Buffer.alloc(source.bytes + 1);
    let position = 0;
    while (position <= source.bytes) {
      signal?.throwIfAborted();
      const read = await file.read(
        buffer,
        position,
        buffer.length - position,
        position,
      );
      signal?.throwIfAborted();
      if (read.bytesRead === 0) break;
      position += read.bytesRead;
      if (position > source.bytes) throw new RegularFileChangedError(path);
    }
    if (
      position !== source.bytes ||
      !sameRegularFileState(initial, await file.stat()) ||
      !sameRegularFileState(initial, await lstat(path))
    )
      throw new RegularFileChangedError(path);
    const bytes = buffer.subarray(0, position);
    if (digest(bytes) !== source.sha256)
      throw new Error(
        `RISC-V compiler resource content differs from the qualified stock Ghidra 12.1.4 resource: ${path}`,
      );
    outcome = { kind: "complete", bytes };
  } catch (cause: unknown) {
    outcome = { kind: "failed", cause };
  }
  try {
    await owner.close();
  } catch (cleanupCause: unknown) {
    throw new SoftFloatResourceCloseFailure(path, owner, outcome, cleanupCause);
  }
  if (outcome.kind === "failed") throw outcome.cause;
  signal?.throwIfAborted();
  return outcome.bytes;
};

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
      await readQualifiedResource(root, source, signal);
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
  signal?.throwIfAborted();
  if (
    !isAbsolute(runtimeRoot) ||
    (await realpath(committed.installation_root)) !==
      committed.installation_root
  )
    throw new Error(
      "RISC-V compiler module requires absolute private and canonical installation roots.",
    );
  // Verify every source before creating a discoverable module. These are four
  // fixed qualified extents, not a caller-sized directory or dependency scan.
  const sources = {
    language_definitions: await readQualifiedResource(
      committed.installation_root,
      SOURCES.language_definitions,
      signal,
    ),
    decoder: await readQualifiedResource(
      committed.installation_root,
      SOURCES.decoder,
      signal,
    ),
    processor: await readQualifiedResource(
      committed.installation_root,
      SOURCES.processor,
      signal,
    ),
    compiler: await readQualifiedResource(
      committed.installation_root,
      SOURCES.compiler,
      signal,
    ),
  };
  const moduleRoot = join(runtimeRoot, "riscv32-ilp32-module");
  await mkdir(moduleRoot, { mode: 0o700 });
  const languageRoot = join(moduleRoot, "data/languages");
  await mkdir(languageRoot, { recursive: true, mode: 0o700 });
  const files = [
    ["data/languages/rea-rv32-ilp32.sla", sources.decoder],
    ["data/languages/rea-rv32-ilp32.pspec", sources.processor],
    ["data/languages/rea-rv32-ilp32.cspec", sources.compiler],
    [GENERATED.language_definitions.relative_path, DEFINITIONS],
    [GENERATED.manifest.relative_path, MANIFEST],
  ] as const;
  for (const [relative, content] of files) {
    signal?.throwIfAborted();
    await writeFile(join(moduleRoot, relative), content, {
      flag: "wx",
      // Pinned compiled SLA is intentionally immutable: Ghidra otherwise
      // treats missing private include sources as stale and tries to compile.
      mode: relative.endsWith(".sla") ? 0o400 : 0o600,
    });
  }
  signal?.throwIfAborted();
  return moduleRoot;
};
