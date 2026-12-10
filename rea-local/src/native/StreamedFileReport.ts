import type { FileHandle } from "node:fs/promises";
import type { z } from "zod";
import {
  createAnalysisExecution,
  type AnalysisExecution,
  type ExecutionOptions,
  type ProviderIdentity,
} from "../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../application/ArtifactInspection.js";
import { inlineReportEvidence } from "../application/InlineReportService.js";
import {
  withRegularFile,
  RegularFileCleanupFailure,
  retryRegularFileCleanup,
} from "../application/RegularFileRead.js";
import { ArtifactResourceScope } from "../artifacts/ArtifactResourceScope.js";
import { ArtifactReaderFailure } from "../artifacts/ArtifactReader.js";
import { hashOpenedRegularFile } from "../filesystem/StableFileHash.js";
import { RegularFileChangedError } from "../filesystem/RegularFile.js";
import {
  AnalysisError,
  type AnalysisErrorOptions,
} from "../domain/analysisErrorBase.js";
import {
  AnalysisArtifactChangedError,
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
} from "../domain/analysisErrorCore.js";
import { analysisErrorWithCleanupFailure } from "../domain/analysisErrorCleanup.js";
import { createEvidence, type Evidence } from "../domain/evidence.js";
import type { ByteSource } from "../domain/byteSource.js";
import { jsonObjectSchema, type JsonValue } from "../domain/jsonValue.js";
import { err, ok, type Result } from "../domain/result.js";

interface SourceIdentity {
  path: string;
  sha256: string;
  bytes: number;
}
interface Input {
  path: string;
  max_file_bytes: number;
}
interface Definition<I extends Input, R extends JsonValue> {
  operation: string;
  provider: ProviderIdentity;
  label: string;
  predicate: string;
  schema: z.ZodType<R>;
  parse: (
    source: ByteSource,
    artifact: SourceIdentity,
    input: I,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  matches: (report: R, input: I, artifact: SourceIdentity) => boolean;
  format: (report: R) => "mach-o" | "file" | "elf" | "pe";
  limitations: (report: R) => readonly string[];
  expectedFailure: (
    cause: unknown,
    context: AnalysisErrorOptions,
  ) => AnalysisError | undefined;
}
function borrowedSource(
  handle: FileHandle,
  path: string,
  size: number,
  operation: string,
  signal?: AbortSignal,
): ByteSource {
  return {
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
          "Producer requested bytes outside the admitted source.",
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
        if (read.bytesRead === 0) throw new RegularFileChangedError(path);
        filled += read.bytesRead;
      }
      return bytes;
    },
  };
}
/** One owner for streamed identity, borrowed parse I/O, producing fences and failed-close retention. */
export async function inspectStreamedFileReport<
  I extends Input,
  R extends JsonValue,
>(
  resources: ArtifactResourceScope,
  definition: Definition<I, R>,
  input: I,
  options?: ExecutionOptions,
): Promise<Result<AnalysisExecution, AnalysisError>> {
  const { operation, provider, label } = definition;
  const parameters = jsonObjectSchema.parse(
    Object.fromEntries(
      Object.entries(input).filter(([, v]) => v !== undefined),
    ),
  );
  let sourceOnly: Evidence | undefined,
    completed: AnalysisExecution | undefined,
    admitted = false;
  const fileFailure = artifactInspectorFailure({
    operation,
    formatErrors: [ArtifactReaderFailure],
    notReadable: `${label} source is not readable`,
  });
  const failure = (cause: unknown): AnalysisError => {
    const context = {
      cause,
      ...(sourceOnly === undefined ? {} : { partialObservation: sourceOnly }),
    };
    if (options?.signal?.aborted && cause === options.signal.reason)
      return new AnalysisCancelledError(operation, context);
    const expected = definition.expectedFailure(cause, context);
    if (expected !== undefined) return expected;
    if (cause instanceof RegularFileChangedError)
      return new AnalysisArtifactChangedError(
        operation,
        input.path,
        cause.message,
        context,
      );
    if (cause instanceof AnalysisError) {
      if (sourceOnly !== undefined) cause.retainPartialObservation(sourceOnly);
      return cause;
    }
    if (
      cause instanceof Error &&
      "code" in cause &&
      admitted &&
      ["ENOENT", "ENOTDIR", "ELOOP"].includes(String(cause.code))
    )
      return new AnalysisArtifactChangedError(
        operation,
        input.path,
        `Source path changed during ${label} inspection.`,
        context,
      );
    if (
      cause instanceof ArtifactReaderFailure ||
      (cause instanceof Error && "code" in cause)
    ) {
      const mapped = fileFailure(input.path)(cause);
      if (sourceOnly !== undefined) mapped.retainPartialObservation(sourceOnly);
      return mapped;
    }
    return new AnalysisOutputError(
      operation,
      cause instanceof Error ? cause.message : `${label} inspection failed.`,
      context,
    );
  };
  try {
    return await resources.run(async () => {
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
                  `${label} source exceeds max_file_bytes.`,
                  {
                    limit: "max_file_bytes",
                    maximum: input.max_file_bytes,
                    required: stats.size,
                  },
                  {
                    remediationAction:
                      "Raise max_file_bytes (CLI --max-file-bytes) or select a smaller source. Unchanged limits reproduce this refusal; the identity pass still reads all admitted source bytes.",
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
                provider,
                {
                  operation,
                  predicateType: definition.predicate,
                  parameters,
                  result: {
                    phase: "source-read-complete",
                    artifact,
                    inventory_status: "unavailable",
                  },
                  confidence: "observed",
                  locations: [{ kind: "artifact-path", path: artifact.path }],
                  limitations: [
                    "Only the completed stable hash pass is established; no metadata inventory is available. Later parsing and final source validation are separate phases.",
                  ],
                },
              );
              const raw = await definition.parse(
                  borrowedSource(
                    handle,
                    input.path,
                    identity.bytes,
                    operation,
                    options?.signal,
                  ),
                  artifact,
                  input,
                  options?.signal,
                ),
                parsed = definition.schema.safeParse(raw);
              if (
                !parsed.success ||
                !definition.matches(parsed.data, input, artifact)
              )
                throw new AnalysisOutputError(
                  operation,
                  `${label} producer changed captured identity or returned malformed output.`,
                  { cause: parsed.success ? undefined : parsed.error },
                );
              completed = createAnalysisExecution(parsed.data, provider, {
                subject: {
                  path: artifact.path,
                  sha256: artifact.sha256,
                  format: definition.format(parsed.data),
                },
                locations: [{ kind: "artifact-path", path: input.path }],
                limitations: definition.limitations(parsed.data),
              });
              return completed;
            },
            { symlinks: "reject", signal: options?.signal },
          ),
        );
      } catch (cause) {
        if (!(cause instanceof RegularFileCleanupFailure))
          return err(failure(cause));
        const retried = await retryRegularFileCleanup(cause, resources);
        if (retried.cleanup === undefined) {
          if (retried.outcome.kind === "failed")
            return err(failure(retried.outcome.cause));
          return retried.outcome.value === completed && completed !== undefined
            ? ok(completed)
            : err(
                new AnalysisOutputError(
                  operation,
                  "Unverified cleanup outcome.",
                ),
              );
        }
        const retained =
          retried.outcome.kind === "completed" &&
          retried.outcome.value === completed
            ? completed
            : undefined;
        const partial =
          retained === undefined
            ? sourceOnly
            : inlineReportEvidence(
                operation,
                retained,
                input,
                retained.result,
                "derived",
              );
        const primary =
          retried.outcome.kind === "failed"
            ? failure(retried.outcome.cause)
            : options?.signal?.aborted
              ? new AnalysisCancelledError(operation, {
                  cause: options.signal.reason,
                  ...(partial === undefined
                    ? {}
                    : { partialObservation: partial }),
                })
              : new AnalysisOutputError(
                  operation,
                  `${label} completed but descriptor cleanup is unconfirmed.`,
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
              `${label} source remains owned.`,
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
