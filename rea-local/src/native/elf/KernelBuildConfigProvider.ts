import type { FileHandle } from "node:fs/promises";
import {
  createAnalysisExecution,
  type ExecutionOptions,
  type AnalysisExecution,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import { inlineReportEvidence } from "../../application/InlineReportService.js";
import {
  withRegularFile,
  RegularFileCleanupFailure,
  retryRegularFileCleanup,
} from "../../application/RegularFileRead.js";
import { KERNEL_BUILD_CONFIG_PROVIDER } from "../../application/InvestigationProviders.js";
import type { KernelBuildConfigPort } from "../../application/binaryDiagnostics/KernelBuildConfigPort.js";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { hashOpenedRegularFile } from "../../filesystem/StableFileHash.js";
import { RegularFileChangedError } from "../../filesystem/RegularFile.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisArtifactChangedError,
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
} from "../../domain/analysisErrorCore.js";
import { analysisErrorWithCleanupFailure } from "../../domain/analysisErrorCleanup.js";
import { createEvidence, type Evidence } from "../../domain/evidence.js";
import {
  kernelBuildConfigSchema,
  kernelBuildConfigMatchesSelection,
  type InspectKernelBuildConfigInput,
} from "../../domain/native/kernelBuildConfig.js";
import type { ByteSource } from "../../domain/byteSource.js";
import { err, ok } from "../../domain/result.js";
import {
  KernelBuildConfigBudgetFailure,
  parseKernelBuildConfigFromHandle,
} from "./KernelBuildConfig.js";

const operation = "inspect_kernel_build_config";
const fileFailure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure],
  notReadable: "Kernel config source is not readable",
});

/** Positional I/O borrows the admitted descriptor; the regular-file owner alone closes it. */
const byteSource = (
  handle: FileHandle,
  size: number,
  signal?: AbortSignal,
): ByteSource => ({
  size,
  async readRange(offset, length) {
    signal?.throwIfAborted();
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(length) ||
      offset < 0 ||
      length < 0 ||
      offset > size - length
    )
      throw new AnalysisOutputError(
        operation,
        "Kernel config reader requested a range outside the admitted source.",
      );
    const bytes = Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const read = await handle.read(
        bytes,
        filled,
        length - filled,
        offset + filled,
      );
      signal?.throwIfAborted();
      if (read.bytesRead === 0) break;
      filled += read.bytesRead;
    }
    return bytes.subarray(0, filled);
  },
});

/** Stable streamed source identity, parser provenance, and retained failed-close ownership. */
export class KernelBuildConfigProvider implements KernelBuildConfigPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  async inspect(
    input: InspectKernelBuildConfigInput,
    options?: ExecutionOptions,
  ) {
    let sourceOnly: Evidence | undefined,
      completedExecution: AnalysisExecution | undefined,
      admitted = false;
    const { name, ...selected } = input;
    const failure = (cause: unknown): AnalysisError => {
      const context = {
        cause,
        ...(sourceOnly === undefined ? {} : { partialObservation: sourceOnly }),
      };
      if (options?.signal?.aborted === true && cause === options.signal.reason)
        return new AnalysisCancelledError(operation, context);
      if (cause instanceof KernelBuildConfigBudgetFailure)
        return new AnalysisResourceConstraintError(
          operation,
          "memory",
          cause.message,
          {
            limit: cause.knob,
            maximum: cause.maximum,
            ...(cause.required === undefined
              ? {}
              : { required: cause.required }),
          },
          {
            ...context,
            remediationAction:
              cause.knob === "host_buffer_bytes"
                ? "Select a smaller compressed or inflated input; this Node host cannot represent the required Buffer. Raising caller budgets does not change this boundary."
                : `Raise ${cause.knob} (CLI --${cause.knob.replaceAll("_", "-")}) or select a smaller input. Unchanged limits reproduce this refusal; larger budgets increase memory/output.`,
          },
        );
      if (cause instanceof RegularFileChangedError)
        return new AnalysisArtifactChangedError(
          operation,
          input.path,
          cause.message,
          context,
        );
      if (cause instanceof AnalysisError) {
        if (sourceOnly !== undefined)
          cause.retainPartialObservation(sourceOnly);
        return cause;
      }
      if (cause instanceof Error && "code" in cause) {
        if (
          admitted &&
          ["ENOENT", "ENOTDIR", "ELOOP"].includes(String(cause.code))
        )
          return new AnalysisArtifactChangedError(
            operation,
            input.path,
            "Source path changed during kernel config inspection.",
            context,
          );
        const mapped = fileFailure(input.path)(cause);
        if (sourceOnly !== undefined)
          mapped.retainPartialObservation(sourceOnly);
        return mapped;
      }
      if (cause instanceof ArtifactReaderFailure) {
        const mapped = fileFailure(input.path)(cause);
        if (sourceOnly !== undefined)
          mapped.retainPartialObservation(sourceOnly);
        return mapped;
      }
      return new AnalysisOutputError(
        operation,
        cause instanceof Error
          ? cause.message
          : "Kernel config inspection failed.",
        context,
      );
    };
    try {
      return await this.resources.run(async () => {
        try {
          return ok(
            await withRegularFile(
              input.path,
              async (handle, stats) => {
                admitted = true;
                if (!Number.isSafeInteger(stats.size) || stats.size < 0)
                  throw new AnalysisInputError(operation, undefined, [
                    {
                      path: ["path"],
                      reason: "invalid_value",
                      message:
                        "Source size exceeds exact filesystem coordinates.",
                    },
                  ]);
                if (stats.size > input.max_file_bytes)
                  throw new AnalysisResourceConstraintError(
                    operation,
                    "file-size",
                    "Kernel source exceeds max_file_bytes.",
                    {
                      limit: "max_file_bytes",
                      maximum: input.max_file_bytes,
                      required: stats.size,
                    },
                    {
                      remediationAction:
                        "Raise max_file_bytes (CLI --max-file-bytes) or select a smaller source. Unchanged limits reproduce this refusal; hashing and scans still read admitted source bytes.",
                    },
                  );
                const identity = await hashOpenedRegularFile(
                  handle,
                  input.path,
                  options?.signal,
                );
                const artifact = {
                  path: input.path,
                  sha256: identity.sha256,
                  bytes: identity.bytes,
                };
                sourceOnly = createEvidence(
                  {
                    path: artifact.path,
                    sha256: artifact.sha256,
                    format: "file",
                  },
                  KERNEL_BUILD_CONFIG_PROVIDER,
                  {
                    operation,
                    predicateType: "rea.kernel-config-source-read",
                    parameters: {
                      ...selected,
                      ...(name === undefined ? {} : { name }),
                    },
                    result: {
                      phase: "source-read-complete",
                      artifact,
                      inventory_status: "unavailable",
                    },
                    confidence: "observed",
                    locations: [{ kind: "artifact-path", path: artifact.path }],
                    limitations: [
                      "Only the completed stable hash pass is established; no kernel config inventory is available. Later parsing and final source validation are separate phases.",
                    ],
                  },
                );
                const raw = await parseKernelBuildConfigFromHandle(
                  byteSource(handle, identity.bytes, options?.signal),
                  artifact,
                  input,
                  options?.signal,
                );
                const parsed = kernelBuildConfigSchema.safeParse(raw);
                if (
                  !parsed.success ||
                  parsed.data.artifact.path !== input.path ||
                  parsed.data.artifact.sha256 !== identity.sha256 ||
                  parsed.data.artifact.bytes !== identity.bytes ||
                  !kernelBuildConfigMatchesSelection(parsed.data, input)
                )
                  throw new AnalysisOutputError(
                    operation,
                    "Kernel config producer changed source identity or returned malformed output.",
                    { cause: parsed.success ? undefined : parsed.error },
                  );
                completedExecution = createAnalysisExecution(
                  parsed.data,
                  KERNEL_BUILD_CONFIG_PROVIDER,
                  {
                    subject: {
                      path: input.path,
                      sha256: identity.sha256,
                      format: parsed.data.format,
                    },
                    locations: [{ kind: "artifact-path", path: input.path }],
                    limitations: parsed.data.limitations,
                  },
                );
                return completedExecution;
              },
              { symlinks: "reject", signal: options?.signal },
            ),
          );
        } catch (cause) {
          if (!(cause instanceof RegularFileCleanupFailure))
            return err(failure(cause));
          const retried = await retryRegularFileCleanup(cause, this.resources);
          if (retried.cleanup === undefined) {
            if (retried.outcome.kind === "failed")
              return err(failure(retried.outcome.cause));
            if (
              completedExecution === undefined ||
              retried.outcome.value !== completedExecution
            )
              return err(
                new AnalysisOutputError(
                  operation,
                  "Unverified cleanup outcome.",
                ),
              );
            return ok(completedExecution);
          }
          const completed =
            retried.outcome.kind === "completed" &&
            retried.outcome.value === completedExecution
              ? completedExecution
              : undefined;
          const partial =
            completed === undefined
              ? sourceOnly
              : inlineReportEvidence(
                  operation,
                  completed,
                  input,
                  completed.result,
                  "derived",
                );
          const primary =
            retried.outcome.kind === "failed"
              ? failure(retried.outcome.cause)
              : options?.signal?.aborted === true
                ? new AnalysisCancelledError(operation, {
                    cause: options.signal.reason,
                    ...(partial === undefined
                      ? {}
                      : { partialObservation: partial }),
                  })
                : new AnalysisOutputError(
                    operation,
                    "Kernel config completed but descriptor cleanup is unconfirmed.",
                    {
                      cause,
                      ...(partial === undefined
                        ? {}
                        : { partialObservation: partial }),
                    },
                  );
          return err(
            analysisErrorWithCleanupFailure(
              primary,
              new AnalysisOutputError(
                operation,
                "Kernel config source remains owned.",
                { cause: cause.cleanupCause, cleanup: retried.cleanup },
              ),
              operation,
            ),
          );
        }
      });
    } catch (cause) {
      return err(failure(cause));
    }
  }
}
