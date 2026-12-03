import { rawBinaryCliOptions, cliRawBinarySelection } from "./options.js";
import { artifactInventoryInputSchema } from "../contracts/artifactToolContracts.js";
import {
  targetFormatHintSchema,
  espFlashSelectionInputSchema,
} from "../domain/targetFormatSelection.js";
import { firmwareCapacityInputShape } from "../domain/firmware/firmwareCapacity.js";
import { z } from "incur";

import type { DirectAnalysis } from "../composition/directAnalysis.js";
import { createArtifactExtractionDestination } from "../application/artifacts/ArtifactExtractionDestination.js";
import { logCliCommand } from "../cliLogging.js";
import { CLI_COMMANDS } from "../cliCommandNames.js";
import type { Logger } from "pino";
import type { CliInstance } from "./types.js";

export const registerArtifactCommands = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  registerInspectionCommand(cli, logger, runProviderAnalysis);
  registerExtractionCommand(cli, logger, runProviderAnalysis);
  registerInterfaceBuilderCommand(cli, logger, runProviderAnalysis);
  registerAssetCatalogCommand(cli, logger, runProviderAnalysis);
  registerDylibResolutionCommand(cli, logger, runProviderAnalysis);
  cli.command(CLI_COMMANDS.inspectKeyedArchive, {
    description:
      "Inspect a Foundation keyed archive as an object-reference graph",
    args: z.object({
      path: z.string().describe("Foundation plist archive or Apple app bundle"),
      archive: z
        .string()
        .default(".")
        .describe("Relative archive path when the target is a bundle"),
    }),
    options: z.object({
      root: z.string().optional().describe("Named $top archive root"),
      offset: z
        .number()
        .int()
        .min(0)
        .default(0)
        .describe("First original object-table index"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(20000)
        .default(20000)
        .describe("Maximum object-table entries to return"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectKeyedArchive, () =>
        runProviderAnalysis(
          args.path,
          "inspect_keyed_archive",
          {
            path: args.archive,
            offset: options.offset,
            limit: options.limit,
            ...(options.root === undefined ? {} : { root: options.root }),
          },
          logger,
        ),
      ),
  });
};

const registerDylibResolutionCommand = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  cli.command(CLI_COMMANDS.traceDylibResolution, {
    description:
      "Trace dyld load-path resolution for a Mach-O or every executable in an app bundle",
    args: z.object({
      path: z.string().describe("Mach-O file or Apple .app bundle path"),
    }),
    options: z.object({
      root: z
        .array(z.string())
        .optional()
        .describe(
          "Process root relative to the bundle or the Mach-O's directory (repeatable)",
        ),
      architecture: z
        .enum(["arm64", "arm64e", "x86_64"])
        .optional()
        .describe("Trace only this slice of each root"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.traceDylibResolution, () =>
        runProviderAnalysis(
          args.path,
          "trace_dylib_resolution",
          {
            ...(options.root === undefined ? {} : { roots: options.root }),
            ...(options.architecture === undefined
              ? {}
              : { architecture: options.architecture }),
          },
          logger,
        ),
      ),
  });
};

const registerAssetCatalogCommand = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  cli.command(CLI_COMMANDS.inspectAssetCatalog, {
    description: "Inspect compiled Apple asset catalog metadata",
    args: z.object({ path: z.string().describe("Apple .app bundle path") }),
    options: z.object({
      offset: z
        .number()
        .int()
        .min(0)
        .default(0)
        .describe("First metadata record"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(10_000)
        .default(1_000)
        .describe("Maximum records to return"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.inspectAssetCatalog, () =>
        runProviderAnalysis(
          args.path,
          "inspect_asset_catalog",
          { offset: options.offset, limit: options.limit },
          logger,
        ),
      ),
  });
};

const registerInterfaceBuilderCommand = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  cli.command(CLI_COMMANDS.decodeInterfaceBuilder, {
    description:
      "Decode compiled storyboard and nib archives from an app bundle",
    args: z.object({
      path: z.string().describe("Apple .app bundle path"),
    }),
    options: z.object({
      maxDocuments: z
        .number()
        .int()
        .min(1)
        .max(64)
        .default(64)
        .describe("Maximum archives to decode"),
      maxObjects: z
        .number()
        .int()
        .min(1)
        .max(20_000)
        .default(20_000)
        .describe("Maximum graph objects"),
      maxConnections: z
        .number()
        .int()
        .min(1)
        .max(40_000)
        .default(40_000)
        .describe("Maximum decoded connections"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, "decode-interface-builder", () =>
        runProviderAnalysis(
          args.path,
          "decode_interface_builder",
          {
            max_documents: options.maxDocuments,
            max_objects: options.maxObjects,
            max_connections: options.maxConnections,
          },
          logger,
        ),
      ),
  });
};

const registerExtractionCommand = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  cli.command(CLI_COMMANDS.extractArtifact, {
    description: "Extract all regular artifact contents safely",
    args: z.object({
      path: z.string().describe("Application or package path"),
    }),
    options: z.object({
      "target-format": targetFormatHintSchema.exactOptional(),
      ...rawBinaryCliOptions,
      flashOffset: espFlashSelectionInputSchema.shape.flash_offset,
      partitionTableOffset:
        espFlashSelectionInputSchema.shape.partition_table_offset,
      androidOtaPartitionIndex:
        artifactInventoryInputSchema.shape.android_ota_partition_index,
      maxFirmwareOutputBytes:
        firmwareCapacityInputShape.max_firmware_output_bytes,
      maxFirmwareFileBytes: firmwareCapacityInputShape.max_firmware_file_bytes,
      maxFirmwareRuns: firmwareCapacityInputShape.max_firmware_runs,
      maxFirmwareElements: firmwareCapacityInputShape.max_firmware_elements,
      maxFirmwareHashBytes: firmwareCapacityInputShape.max_firmware_hash_bytes,
      maxFirmwareTreeNodes: firmwareCapacityInputShape.max_firmware_tree_nodes,
      maxFirmwareTreeProperties:
        firmwareCapacityInputShape.max_firmware_tree_properties,
      maxFirmwareTreeDepth: firmwareCapacityInputShape.max_firmware_tree_depth,
      maxFirmwareMetadataBytes:
        firmwareCapacityInputShape.max_firmware_metadata_bytes,
      integrityPolicy: z
        .enum(["fail", "record-and-continue"])
        .default("fail")
        .describe("Behavior when declared artifact integrity does not match"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, "extract-artifact", () =>
        runProviderAnalysis(
          args.path,
          "extract_artifact",
          {
            integrity_policy: options.integrityPolicy,
            ...(options.androidOtaPartitionIndex === undefined
              ? {}
              : {
                  android_ota_partition_index: options.androidOtaPartitionIndex,
                }),
            ...(options.maxFirmwareOutputBytes === undefined
              ? {}
              : { max_firmware_output_bytes: options.maxFirmwareOutputBytes }),
            ...(options.maxFirmwareFileBytes === undefined
              ? {}
              : { max_firmware_file_bytes: options.maxFirmwareFileBytes }),
            ...(options.maxFirmwareRuns === undefined
              ? {}
              : { max_firmware_runs: options.maxFirmwareRuns }),
            ...(options.maxFirmwareElements === undefined
              ? {}
              : { max_firmware_elements: options.maxFirmwareElements }),
            ...(options.maxFirmwareHashBytes === undefined
              ? {}
              : { max_firmware_hash_bytes: options.maxFirmwareHashBytes }),
            ...(options.maxFirmwareTreeNodes === undefined
              ? {}
              : { max_firmware_tree_nodes: options.maxFirmwareTreeNodes }),
            ...(options.maxFirmwareTreeProperties === undefined
              ? {}
              : {
                  max_firmware_tree_properties:
                    options.maxFirmwareTreeProperties,
                }),
            ...(options.maxFirmwareTreeDepth === undefined
              ? {}
              : { max_firmware_tree_depth: options.maxFirmwareTreeDepth }),
            ...(options.maxFirmwareMetadataBytes === undefined
              ? {}
              : {
                  max_firmware_metadata_bytes: options.maxFirmwareMetadataBytes,
                }),
            output_root: createArtifactExtractionDestination(),
          },
          logger,
          undefined,
          {
            ...(cliRawBinarySelection(options) === undefined
              ? {}
              : { rawBinarySelection: cliRawBinarySelection(options)! }),
            ...(options["target-format"] === undefined
              ? {}
              : { formatHint: options["target-format"] }),
            ...(options["target-format"] !== "esp-flash-image" &&
            options.flashOffset === undefined &&
            options.partitionTableOffset === undefined
              ? {}
              : {
                  espFlashSelection: {
                    ...(options.flashOffset === undefined
                      ? {}
                      : { flash_offset: options.flashOffset }),
                    ...(options.partitionTableOffset === undefined
                      ? {}
                      : {
                          partition_table_offset: options.partitionTableOffset,
                        }),
                  },
                }),
          },
        ),
      ),
  });
};

const registerInspectionCommand = (
  cli: CliInstance,
  logger: Logger,
  runProviderAnalysis: DirectAnalysis["runProviderAnalysis"],
): void => {
  cli.command(CLI_COMMANDS.inspectArtifact, {
    description:
      "Inspect one artifact and return all available observations and next probes",
    args: z.object({
      path: z.string().describe("Application or package path"),
    }),
    options: z.object({
      "target-format": targetFormatHintSchema.exactOptional(),
      ...rawBinaryCliOptions,
      flashOffset: espFlashSelectionInputSchema.shape.flash_offset,
      partitionTableOffset:
        espFlashSelectionInputSchema.shape.partition_table_offset,
      androidOtaPartitionIndex:
        artifactInventoryInputSchema.shape.android_ota_partition_index,
      maxFirmwareOutputBytes:
        firmwareCapacityInputShape.max_firmware_output_bytes,
      maxFirmwareFileBytes: firmwareCapacityInputShape.max_firmware_file_bytes,
      maxFirmwareRuns: firmwareCapacityInputShape.max_firmware_runs,
      maxFirmwareElements: firmwareCapacityInputShape.max_firmware_elements,
      maxFirmwareHashBytes: firmwareCapacityInputShape.max_firmware_hash_bytes,
      maxFirmwareTreeNodes: firmwareCapacityInputShape.max_firmware_tree_nodes,
      maxFirmwareTreeProperties:
        firmwareCapacityInputShape.max_firmware_tree_properties,
      maxFirmwareTreeDepth: firmwareCapacityInputShape.max_firmware_tree_depth,
      maxFirmwareMetadataBytes:
        firmwareCapacityInputShape.max_firmware_metadata_bytes,
      integrityPolicy: z
        .enum(["fail", "record-and-continue"])
        .default("fail")
        .describe("Behavior when declared artifact integrity does not match"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, "inspect-artifact", () =>
        runProviderAnalysis(
          args.path,
          "inspect_artifact",
          {
            integrity_policy: options.integrityPolicy,
            ...(options.androidOtaPartitionIndex === undefined
              ? {}
              : {
                  android_ota_partition_index: options.androidOtaPartitionIndex,
                }),
            ...(options.maxFirmwareOutputBytes === undefined
              ? {}
              : { max_firmware_output_bytes: options.maxFirmwareOutputBytes }),
            ...(options.maxFirmwareFileBytes === undefined
              ? {}
              : { max_firmware_file_bytes: options.maxFirmwareFileBytes }),
            ...(options.maxFirmwareRuns === undefined
              ? {}
              : { max_firmware_runs: options.maxFirmwareRuns }),
            ...(options.maxFirmwareElements === undefined
              ? {}
              : { max_firmware_elements: options.maxFirmwareElements }),
            ...(options.maxFirmwareHashBytes === undefined
              ? {}
              : { max_firmware_hash_bytes: options.maxFirmwareHashBytes }),
            ...(options.maxFirmwareTreeNodes === undefined
              ? {}
              : { max_firmware_tree_nodes: options.maxFirmwareTreeNodes }),
            ...(options.maxFirmwareTreeProperties === undefined
              ? {}
              : {
                  max_firmware_tree_properties:
                    options.maxFirmwareTreeProperties,
                }),
            ...(options.maxFirmwareTreeDepth === undefined
              ? {}
              : { max_firmware_tree_depth: options.maxFirmwareTreeDepth }),
            ...(options.maxFirmwareMetadataBytes === undefined
              ? {}
              : {
                  max_firmware_metadata_bytes: options.maxFirmwareMetadataBytes,
                }),
          },
          logger,
          undefined,
          {
            ...(cliRawBinarySelection(options) === undefined
              ? {}
              : { rawBinarySelection: cliRawBinarySelection(options)! }),
            ...(options["target-format"] === undefined
              ? {}
              : { formatHint: options["target-format"] }),
            ...(options["target-format"] !== "esp-flash-image" &&
            options.flashOffset === undefined &&
            options.partitionTableOffset === undefined
              ? {}
              : {
                  espFlashSelection: {
                    ...(options.flashOffset === undefined
                      ? {}
                      : { flash_offset: options.flashOffset }),
                    ...(options.partitionTableOffset === undefined
                      ? {}
                      : {
                          partition_table_offset: options.partitionTableOffset,
                        }),
                  },
                }),
          },
        ),
      ),
  });
};
