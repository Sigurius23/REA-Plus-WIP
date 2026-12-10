import { inspectPeUnwindRangesInputSchema } from "../domain/native/peUnwindRanges.js";
import { inspectPeOverlayInputSchema } from "../domain/native/peOverlay.js";
import { inspectMachoFunctionStartsInputSchema } from "../domain/native/machoFunctionStarts.js";
import { inspectKernelBuildConfigInputSchema } from "../domain/native/kernelBuildConfig.js";
import { inspectKernelModuleInputSchema } from "../domain/native/kernelModule.js";
import { inspectElfUnwindRangesInputSchema } from "../domain/native/elfUnwindRanges.js";
import { inspectElfDependenciesInputSchema } from "../domain/native/elfDependencies.js";
import { completeLocalInspection } from "./localInspection.js";
import { inspectElfDebugLinkInputSchema } from "../domain/native/elfDebugLink.js";
import { inspectElfNotesInputSchema } from "../domain/native/elfNotes.js";
import { inspectByteEntropyInputSchema } from "../domain/native/byteEntropy.js";
import { inspectDevicetreeInputSchema } from "../domain/firmware/devicetree.js";
import { runCliRetainedAnalysis } from "./retainedAnalysis.js";
import { jsonValueSchema } from "../domain/jsonValue.js";
import { searchChromiumResourcesInputSchema } from "../domain/native/chromiumResourceSearch.js";
import { z } from "incur";
import { resolve } from "node:path";
import {
  createByteEntropyService,
  createDevicetreeService,
  createRecordedCrashService,
  createBinaryLayoutService,
  createElfNotesService,
  createElfUnwindRangesService,
  createKernelModuleService,
  createKernelBuildConfigService,
  createMachoFunctionStartsService,
  createPeOverlayService,
  createPeUnwindRangesService,
  createElfDependenciesService,
  createElfDebugLinkService,
  createPeResourcesService,
  createNativeTableDispatchService,
  createFunctionEmulationService,
  createChromiumResourcesService,
  createChromiumResourceSearchService,
} from "../composition/binaryDiagnostics.js";
import { CLI_COMMANDS } from "../cliCommandNames.js";
import { logCliCommand } from "../cliLogging.js";
import { projectAnalysisError } from "../domain/analysisErrorProjection.js";
import type { Logger } from "pino";
import type { CliInstance } from "./types.js";
import { withCommandCancellation } from "./commandCancellation.js";
import { inspectPeResourcesInputSchema } from "../domain/native/peResources.js";
import { inspectChromiumResourcesInputSchema } from "../domain/native/chromiumResources.js";
import { parseCliJsonInput, resolveCliJsonPaths } from "../cliJsonInput.js";

/** Inspect operator-selected files through the same shared workflow as MCP. */
export const registerBinaryDiagnosticsCommands = (
  cli: CliInstance,
  logger: Logger,
  environment: Readonly<NodeJS.ProcessEnv>,
): void => {
  const unwind = inspectPeUnwindRangesInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectPeUnwindRanges, {
    description:
      "Inspect x64 PE exception metadata and declared chained ranges",
    args: z.object({ path: z.string() }),
    options: z.object({
      maxFileBytes: unwind.max_file_bytes,
      maxReadBytes: unwind.max_read_bytes,
      maxEntries: unwind.max_entries,
      maxTableBytes: unwind.max_table_bytes,
      maxOutputBytes: unwind.max_output_bytes,
      kind: unwind.kind,
      offset: unwind.offset,
      limit: unwind.limit,
      evidenceOutput: z.string().optional(),
    }),
    run: ({ args, options: o }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectPeUnwindRanges, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createPeUnwindRangesService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: o.maxFileBytes,
                max_read_bytes: o.maxReadBytes,
                max_entries: o.maxEntries,
                max_table_bytes: o.maxTableBytes,
                max_output_bytes: o.maxOutputBytes,
                kind: o.kind,
                offset: o.offset,
                limit: o.limit,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "pe-unwind-ranges-reader",
              operation: "inspect_pe_unwind_ranges",
              path: args.path,
              cleanupMessage: "PE unwind source cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_pe_unwind_ranges",
            detail: "complete",
            evidenceOutput: o.evidenceOutput,
          },
        ),
      ),
  });
  const overlay = inspectPeOverlayInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectPeOverlay, {
    description: "Inspect declared PE image end and appended file bytes",
    args: z.object({ path: z.string() }),
    options: z.object({
      maxFileBytes: overlay.max_file_bytes,
      sectionOffset: overlay.section_offset,
      sectionLimit: overlay.section_limit,
      evidenceOutput: z.string().optional(),
    }),
    run: ({ args, options: o }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectPeOverlay, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createPeOverlayService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: o.maxFileBytes,
                section_offset: o.sectionOffset,
                section_limit: o.sectionLimit,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "pe-overlay-reader",
              operation: "inspect_pe_overlay",
              path: args.path,
              cleanupMessage: "PE source cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_pe_overlay",
            detail: "complete",
            evidenceOutput: o.evidenceOutput,
          },
        ),
      ),
  });
  const machoShape = inspectMachoFunctionStartsInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectMachoFunctionStarts, {
    description:
      "Inspect serialized Mach-O function starts and inline-data declarations",
    args: z.object({
      path: z.string().describe("Local thin or universal Mach-O"),
    }),
    options: z.object({
      architecture: machoShape.architecture,
      sliceIndex: machoShape.slice_index,
      maxFileBytes: machoShape.max_file_bytes,
      maxReadBytes: machoShape.max_read_bytes,
      maxStructureBytes: machoShape.max_structure_bytes,
      maxMetadataEntries: machoShape.max_metadata_entries,
      maxEntries: machoShape.max_entries,
      maxOutputBytes: machoShape.max_output_bytes,
      kind: machoShape.kind,
      offset: machoShape.offset,
      limit: machoShape.limit,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options: o }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectMachoFunctionStarts, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createMachoFunctionStartsService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                ...(o.architecture === undefined
                  ? {}
                  : { architecture: o.architecture }),
                ...(o.sliceIndex === undefined
                  ? {}
                  : { slice_index: o.sliceIndex }),
                max_file_bytes: o.maxFileBytes,
                max_read_bytes: o.maxReadBytes,
                max_structure_bytes: o.maxStructureBytes,
                max_metadata_entries: o.maxMetadataEntries,
                max_entries: o.maxEntries,
                max_output_bytes: o.maxOutputBytes,
                kind: o.kind,
                offset: o.offset,
                limit: o.limit,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "macho-function-starts-reader",
              operation: "inspect_macho_function_starts",
              path: args.path,
              cleanupMessage: "Mach-O source cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_macho_function_starts",
            detail: "complete",
            evidenceOutput: o.evidenceOutput,
          },
        ),
      ),
  });
  const configShape = inspectKernelBuildConfigInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectKernelBuildConfig, {
    description:
      "Inspect serialized Linux kernel build declarations without booting code",
    args: z.object({
      path: z.string().describe("Local kernel image or configs module"),
    }),
    options: z.object({
      maxFileBytes: configShape.max_file_bytes,
      maxEntries: configShape.max_entries,
      maxConfigBytes: configShape.max_config_bytes,
      maxPayloadBytes: configShape.max_payload_bytes,
      maxCompressedBytes: configShape.max_compressed_bytes,
      maxCandidates: configShape.max_candidates,
      maxTotalConfigBytes: configShape.max_total_config_bytes,
      maxDecodedBytes: configShape.max_decoded_bytes,
      maxBannerBytes: configShape.max_banner_bytes,
      offset: configShape.offset,
      limit: configShape.limit,
      name: configShape.name,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectKernelBuildConfig, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createKernelBuildConfigService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_entries: options.maxEntries,
                max_config_bytes: options.maxConfigBytes,
                max_payload_bytes: options.maxPayloadBytes,
                max_compressed_bytes: options.maxCompressedBytes,
                max_candidates: options.maxCandidates,
                max_total_config_bytes: options.maxTotalConfigBytes,
                max_decoded_bytes: options.maxDecodedBytes,
                max_banner_bytes: options.maxBannerBytes,
                offset: options.offset,
                limit: options.limit,
                name: options.name,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "kernel-build-config-reader",
              operation: "inspect_kernel_build_config",
              path: args.path,
              cleanupMessage:
                "Kernel build-config file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_kernel_build_config",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const moduleShape = inspectKernelModuleInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectKernelModule, {
    description:
      "Inspect serialized Linux module declarations without loading code",
    args: z.object({ path: z.string().describe("Local ELF module") }),
    options: z.object({
      maxFileBytes: moduleShape.max_file_bytes,
      maxSections: moduleShape.max_sections,
      maxEntries: moduleShape.max_entries,
      maxDecodedBytes: moduleShape.max_decoded_bytes,
      maxRawBytes: moduleShape.max_raw_bytes,
      maxModinfoKeyBytes: moduleShape.max_modinfo_key_bytes,
      maxModinfoValueBytes: moduleShape.max_modinfo_value_bytes,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectKernelModule, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createKernelModuleService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_sections: options.maxSections,
                max_entries: options.maxEntries,
                max_decoded_bytes: options.maxDecodedBytes,
                max_raw_bytes: options.maxRawBytes,
                max_modinfo_key_bytes: options.maxModinfoKeyBytes,
                max_modinfo_value_bytes: options.maxModinfoValueBytes,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "kernel-module-reader",
              operation: "inspect_kernel_module",
              path: args.path,
              cleanupMessage: "Kernel module file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_kernel_module",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const unwindShape = inspectElfUnwindRangesInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectElfUnwindRanges, {
    description:
      "Inspect serialized ELF unwind ranges without executing the target",
    args: z.object({ path: z.string().describe("Local ELF image") }),
    options: z.object({
      maxFileBytes: unwindShape.max_file_bytes,
      maxRanges: unwindShape.max_ranges,
      maxRecords: unwindShape.max_records,
      maxSymbols: unwindShape.max_symbols,
      maxHeaderEntries: unwindShape.max_header_entries,
      maxDynamicEntries: unwindShape.max_dynamic_entries,
      maxDecodedBytes: unwindShape.max_decoded_bytes,
      offset: unwindShape.offset,
      limit: unwindShape.limit,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectElfUnwindRanges, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createElfUnwindRangesService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_ranges: options.maxRanges,
                max_records: options.maxRecords,
                max_symbols: options.maxSymbols,
                max_header_entries: options.maxHeaderEntries,
                max_dynamic_entries: options.maxDynamicEntries,
                max_decoded_bytes: options.maxDecodedBytes,
                offset: options.offset,
                limit: options.limit,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "elf-unwind-reader",
              operation: "inspect_elf_unwind_ranges",
              path: args.path,
              cleanupMessage: "ELF unwind file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_elf_unwind_ranges",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const dependencyShape = inspectElfDependenciesInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectElfDependencies, {
    description:
      "Inspect ELF load-time dependency declarations without execution or library resolution",
    args: z.object({ path: z.string().describe("Local ELF image") }),
    options: z.object({
      maxFileBytes: dependencyShape.max_file_bytes,
      maxDynamicEntries: dependencyShape.max_dynamic_entries,
      maxNeeded: dependencyShape.max_needed,
      maxVersions: dependencyShape.max_versions,
      maxSymbols: dependencyShape.max_symbols,
      maxImports: dependencyShape.max_imports,
      maxHashEntries: dependencyShape.max_hash_entries,
      maxDecodedBytes: dependencyShape.max_decoded_bytes,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectElfDependencies, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createElfDependenciesService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_dynamic_entries: options.maxDynamicEntries,
                max_needed: options.maxNeeded,
                max_versions: options.maxVersions,
                max_symbols: options.maxSymbols,
                max_imports: options.maxImports,
                max_hash_entries: options.maxHashEntries,
                max_decoded_bytes: options.maxDecodedBytes,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "elf-dependency-reader",
              operation: "inspect_elf_dependencies",
              path: args.path,
              cleanupMessage: "ELF dependency file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_elf_dependencies",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const debugShape = inspectElfDebugLinkInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectElfDebugLink, {
    description:
      "Inspect ELF debug declarations and compare one explicitly selected separate-debug candidate",
    args: z.object({ path: z.string().describe("Local ELF image") }),
    options: z.object({
      candidatePath: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Explicit local candidate; target-derived paths are never opened",
        ),
      maxFileBytes: debugShape.max_file_bytes,
      maxCandidateFileBytes: debugShape.max_candidate_file_bytes,
      maxEntries: debugShape.max_entries,
      maxDecodedBytes: debugShape.max_decoded_bytes,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable complete Evidence bundle"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectElfDebugLink, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createElfDebugLinkService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                ...(options.candidatePath === undefined
                  ? {}
                  : { candidate_path: resolve(options.candidatePath) }),
                max_file_bytes: options.maxFileBytes,
                max_candidate_file_bytes: options.maxCandidateFileBytes,
                max_entries: options.maxEntries,
                max_decoded_bytes: options.maxDecodedBytes,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "elf-debug-link-reader",
              operation: "inspect_elf_debug_link",
              path: args.path,
              cleanupMessage: "ELF debug-link file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_elf_debug_link",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const notesShape = inspectElfNotesInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectElfNotes, {
    description:
      "Inspect ELF note declarations, build IDs and qualified metadata without execution",
    args: z.object({
      path: z.string().describe("Local ELF image"),
    }),
    options: z.object({
      maxFileBytes: notesShape.max_file_bytes,
      maxEntries: notesShape.max_entries,
      maxDecodedBytes: notesShape.max_decoded_bytes,
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable Evidence bundle for the complete note report"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectElfNotes, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createElfNotesService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_entries: options.maxEntries,
                max_decoded_bytes: options.maxDecodedBytes,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "elf-note-reader",
              operation: "inspect_elf_notes",
              path: args.path,
              cleanupMessage: "ELF note file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_elf_notes",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const entropyShape = inspectByteEntropyInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectByteEntropy, {
    description:
      "Inspect file-wide and selected-window byte entropy without executing the input",
    args: z.object({
      path: z.string().describe("Local file for byte distribution analysis"),
    }),
    options: z.object({
      blockSize: z.number().int().default(4096),
      offset: entropyShape.offset,
      length: entropyShape.length,
      maxBlocks: entropyShape.max_blocks,
      detail: z.enum(["complete", "summary"]).default("complete"),
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable Evidence bundle; required for summary"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectByteEntropy, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createByteEntropyService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                block_size: options.blockSize,
                offset: options.offset,
                length: options.length,
                max_blocks: options.maxBlocks,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "byte-entropy-reader",
              operation: "inspect_byte_entropy",
              path: args.path,
              cleanupMessage: "Byte entropy file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_byte_entropy",
            detail: options.detail,
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const treeShape = inspectDevicetreeInputSchema.shape;
  cli.command(CLI_COMMANDS.inspectDevicetree, {
    description:
      "Inspect a stable local FDT, preserving raw properties and qualified interpretations",
    args: z.object({
      path: z.string().describe("Local flattened devicetree file"),
    }),
    options: z.object({
      maxFileBytes: treeShape.max_file_bytes,
      maxNodes: treeShape.max_nodes,
      maxProperties: treeShape.max_properties,
      maxDepth: treeShape.max_depth,
      maxReservations: treeShape.max_reservations,
      maxDecodedBytes: treeShape.max_decoded_bytes,
      detail: z.enum(["complete", "summary"]).default("complete"),
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable Evidence bundle; required for summary"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectDevicetree, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const service = createDevicetreeService();
            const result = await service.inspect(
              {
                path: resolve(args.path),
                max_file_bytes: options.maxFileBytes,
                max_nodes: options.maxNodes,
                max_properties: options.maxProperties,
                max_depth: options.maxDepth,
                max_reservations: options.maxReservations,
                max_decoded_bytes: options.maxDecodedBytes,
              },
              { signal },
            );
            return completeLocalInspection(service, result, {
              provider: "devicetree-reader",
              operation: "inspect_devicetree",
              path: args.path,
              cleanupMessage: "Devicetree file cleanup remains incomplete.",
            });
          },
          {
            operation: "inspect_devicetree",
            detail: options.detail,
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
  const search = createChromiumResourceSearchService();
  const shape = searchChromiumResourcesInputSchema.shape;
  cli.command(CLI_COMMANDS.searchChromiumResources, {
    description:
      "Search bounded decoded Chromium resource windows for literal byte candidates",
    args: z.object({ path: z.string().describe("Local Chromium .pak file") }),
    options: z.object({
      query: shape.query,
      queryEncoding: shape.query_encoding,
      canonicalOffset: shape.canonical_offset,
      scanLimit: shape.scan_limit,
      matchLimit: shape.match_limit,
      maxFileBytes: shape.max_file_bytes,
      maxResourceBytes: shape.max_resource_bytes,
      maxTotalDecodedBytes: shape.max_total_decoded_bytes,
      expectedSha256: shape.expected_sha256,
    }),
    run: ({ args, options }) =>
      withCommandCancellation((signal) =>
        logCliCommand(
          logger,
          CLI_COMMANDS.searchChromiumResources,
          async () => {
            const result = await search.search(
              {
                path: resolve(args.path),
                query: options.query,
                query_encoding: options.queryEncoding,
                canonical_offset: options.canonicalOffset,
                scan_limit: options.scanLimit,
                match_limit: options.matchLimit,
                max_file_bytes: options.maxFileBytes,
                max_resource_bytes: options.maxResourceBytes,
                max_total_decoded_bytes: options.maxTotalDecodedBytes,
                expected_sha256: options.expectedSha256,
              },
              { signal },
            );
            return result.ok
              ? result.value
              : projectAnalysisError(result.error);
          },
        ),
      ),
  });
  const chromium = createChromiumResourcesService();
  cli.command(CLI_COMMANDS.inspectChromiumResources, {
    description:
      "Inspect Chromium DataPack resource IDs, aliases and selected decoded bytes without executing them",
    args: z.object({ path: z.string().describe("Local Chromium .pak file") }),
    options: z.object({
      offset: inspectChromiumResourcesInputSchema.shape.offset,
      limit: inspectChromiumResourcesInputSchema.shape.limit,
      resourceId: inspectChromiumResourcesInputSchema.shape.resource_id,
      stored: z
        .boolean()
        .default(false)
        .describe(
          "Return stored bytes for the selected ID without decompression",
        ),
      maxFileBytes: inspectChromiumResourcesInputSchema.shape.max_file_bytes,
      maxResourceBytes:
        inspectChromiumResourcesInputSchema.shape.max_resource_bytes,
    }),
    run: ({ args, options }) =>
      withCommandCancellation((signal) =>
        logCliCommand(
          logger,
          CLI_COMMANDS.inspectChromiumResources,
          async () => {
            const result = await chromium.inspect(
              {
                path: resolve(args.path),
                offset: options.offset,
                limit: options.limit,
                resource_id: options.resourceId,
                decode: !options.stored,
                max_file_bytes: options.maxFileBytes,
                max_resource_bytes: options.maxResourceBytes,
              },
              { signal },
            );
            return result.ok
              ? result.value
              : projectAnalysisError(result.error);
          },
        ),
      ),
  });
  const emulation = createFunctionEmulationService(environment);
  cli.command(CLI_COMMANDS.emulateFunction, {
    description:
      "Evaluate explicit function state in a bounded emulator; accepts inline JSON or a JSON request file",
    args: z.object({
      inputJson: z.string().describe("Emulation request JSON or file path"),
    }),
    run: ({ args }) =>
      withCommandCancellation((signal) =>
        logCliCommand(logger, CLI_COMMANDS.emulateFunction, async () => {
          const input = await parseCliJsonInput(
            args.inputJson,
            "emulate_function",
          );
          if (!input.ok) return input.error;
          const result = await emulation.emulate(
            resolveCliJsonPaths(input.value, [["path"]]),
            { signal },
          );
          return result.ok ? result.value : projectAnalysisError(result.error);
        }),
      ),
  });
  const dispatch = createNativeTableDispatchService();
  cli.command(CLI_COMMANDS.inspectNativeTableDispatch, {
    description:
      "Inspect selected native table indices and optional conditional direct-call mapping; accepts JSON or a request file",
    args: z.object({
      inputJson: z.string().describe("Dispatch request JSON or file path"),
    }),
    run: ({ args }) =>
      withCommandCancellation((signal) =>
        logCliCommand(
          logger,
          CLI_COMMANDS.inspectNativeTableDispatch,
          async () => {
            const input = await parseCliJsonInput(
              args.inputJson,
              "inspect_native_table_dispatch",
            );
            if (!input.ok) return input.error;
            const result = await dispatch.inspect(
              resolveCliJsonPaths(input.value, [["path"]]),
              { signal },
            );
            return result.ok
              ? result.value
              : projectAnalysisError(result.error);
          },
        ),
      ),
  });
  const pe = createPeResourcesService();
  cli.command(CLI_COMMANDS.inspectPeResources, {
    description:
      "Inspect PE resource identities, payload ranges, hashes and icon-group relationships",
    args: z.object({ path: z.string().describe("Local PE32/PE32+ image") }),
    options: z.object({
      maxFileBytes: inspectPeResourcesInputSchema.shape.max_file_bytes,
      maxEntries: inspectPeResourcesInputSchema.shape.max_entries,
    }),
    run: ({ args, options }) =>
      withCommandCancellation((signal) =>
        logCliCommand(logger, CLI_COMMANDS.inspectPeResources, async () => {
          const result = await pe.inspect(
            {
              path: resolve(args.path),
              max_file_bytes: options.maxFileBytes,
              max_entries: options.maxEntries,
            },
            { signal },
          );
          return result.ok ? result.value : projectAnalysisError(result.error);
        }),
      ),
  });
  const service = createBinaryLayoutService(environment);
  cli.command(CLI_COMMANDS.inspectBinaryLayout, {
    description:
      "Inspect binary file/linked layout without executing the selected object",
    args: z.object({
      path: z.string().describe("Local ELF binary or relocatable object"),
    }),
    run: ({ args }) =>
      withCommandCancellation((signal) =>
        logCliCommand(logger, CLI_COMMANDS.inspectBinaryLayout, async () => {
          const result = await service.inspect(
            { path: resolve(args.path) },
            { signal },
          );
          return result.ok ? result.value : projectAnalysisError(result.error);
        }),
      ),
  });
  const recorded = createRecordedCrashService(environment);
  cli.command(CLI_COMMANDS.inspectRecordedCrash, {
    description:
      "Inspect supplied core registers/signals and optional debugger mapping evidence",
    args: z.object({ path: z.string().describe("Local Linux amd64 ELF core") }),
    options: z.object({
      debuggerContext: z
        .boolean()
        .default(false)
        .describe("Add BYO core-only GDB/pwndbg mapping candidates"),
    }),
    run: ({ args, options }) =>
      withCommandCancellation((signal) =>
        logCliCommand(logger, CLI_COMMANDS.inspectRecordedCrash, async () => {
          const result = await recorded.inspect(
            {
              path: resolve(args.path),
              include_debugger_context: options.debuggerContext,
            },
            { signal },
          );
          return result.ok ? result.value : projectAnalysisError(result.error);
        }),
      ),
  });
};
