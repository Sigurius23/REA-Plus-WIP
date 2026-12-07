import { createHash } from "node:crypto";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { RegularFileChangedError } from "../../filesystem/RegularFile.js";
import {
  withRegularFile,
  RegularFileCleanupFailure,
  retryRegularFileCleanup,
} from "../RegularFileRead.js";
import type { ExecutionOptions } from "../AnalysisProvider.js";
import { parsePathInput } from "../InlineReportService.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { AnalysisCleanupObservation } from "../../domain/analysisErrorBase.js";
import {
  AnalysisAccessDeniedError,
  AnalysisArtifactChangedError,
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
} from "../../domain/analysisErrorCore.js";
import { analysisErrorWithCleanupFailure } from "../../domain/analysisErrorCleanup.js";
import { createEvidence, type Evidence } from "../../domain/evidence.js";
import {
  byteEntropySchema,
  computeBlockEntropy,
  entropyFromCounts,
  inspectByteEntropyInputSchema,
  mergeEntropyRuns,
  type ByteEntropy,
} from "../../domain/native/byteEntropy.js";
import { err, ok, type Result } from "../../domain/result.js";

const operation = "inspect_byte_entropy";
const invalid = (field: string, message: string) =>
  new AnalysisInputError(operation, undefined, [
    { path: [field], reason: "invalid_value", message },
  ]);

/** Streaming local inspection; the existing regular-file owner controls cleanup. */
export class ByteEntropyService {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }

  async inspect(
    rawInput: unknown,
    options?: ExecutionOptions,
  ): Promise<Result<Evidence, AnalysisError>> {
    const parsed = parsePathInput(
      operation,
      inspectByteEntropyInputSchema,
      rawInput,
    );
    if (!parsed.ok) return parsed;
    const input = parsed.value;
    let admitted = false;
    const evidence = (report: ByteEntropy): Evidence =>
      createEvidence(
        { path: input.path, format: "file", sha256: report.artifact.sha256 },
        {
          id: "byte-entropy-reader",
          name: "REA+ byte entropy reader",
          version: "1",
        },
        {
          operation,
          parameters: {
            path: input.path,
            block_size: input.block_size,
            offset: input.offset,
            max_blocks: input.max_blocks,
            ...(input.length === undefined ? {} : { length: input.length }),
          },
          result: report,
          confidence: "derived",
          limitations: report.limitations,
          locations: [{ kind: "artifact-path", path: input.path }],
        },
      );
    const complete = (report: ByteEntropy): Result<Evidence, AnalysisError> => {
      const completed = evidence(report);
      return options?.signal?.aborted === true
        ? err(
            new AnalysisCancelledError(operation, {
              cause: options.signal.reason,
              partialObservation: completed,
            }),
          )
        : ok(completed);
    };
    const failure = (cause: unknown): AnalysisError => {
      if (cause instanceof AnalysisError) return cause;
      if (options?.signal?.aborted === true && cause === options.signal.reason)
        return new AnalysisCancelledError(operation, { cause });
      if (cause instanceof RegularFileChangedError)
        return new AnalysisArtifactChangedError(
          operation,
          input.path,
          cause.message,
          { cause },
        );
      if (cause instanceof Error && "code" in cause) {
        if (cause.code === "EACCES" || cause.code === "EPERM")
          return new AnalysisAccessDeniedError(
            operation,
            input.path,
            cause.code,
            { cause },
          );
        if (
          admitted &&
          ["ENOENT", "ENOTDIR", "ELOOP"].includes(String(cause.code))
        )
          return new AnalysisArtifactChangedError(
            operation,
            input.path,
            "Selected file path changed during inspection.",
            { cause },
          );
        if (
          [
            "ENOENT",
            "ENOTDIR",
            "ELOOP",
            "ENAMETOOLONG",
            "EISDIR",
            "ENOTFILE",
          ].includes(String(cause.code))
        )
          return new AnalysisInputError(operation, { cause }, [
            { path: ["path"], reason: "invalid_value", message: cause.message },
          ]);
      }
      return new AnalysisOutputError(
        operation,
        cause instanceof Error
          ? cause.message
          : "Could not inspect byte entropy.",
        {
          cause,
          ...(cause instanceof ArtifactReaderFailure &&
          cause.cleanup !== undefined
            ? { cleanup: cause.cleanup }
            : {}),
        },
      );
    };
    try {
      return await this.resources.run(async () => {
        try {
          const report = await withRegularFile(
            input.path,
            async (file, stats) => {
              admitted = true;
              const size = stats.size;
              if (!Number.isSafeInteger(size) || size < 0)
                throw invalid(
                  "path",
                  "File size exceeds exact numeric offset representation.",
                );
              if (input.offset > size)
                throw invalid(
                  "offset",
                  "Selected window starts beyond the end of the file.",
                );
              const length = input.length ?? size - input.offset;
              if (length > size - input.offset)
                throw invalid(
                  "length",
                  "Selected window extends beyond the end of the file.",
                );
              const count = Math.ceil(length / input.block_size);
              if (count > input.max_blocks)
                throw new AnalysisResourceConstraintError(
                  operation,
                  "memory",
                  `Selected window requires ${String(count)} retained blocks; max_blocks is ${String(input.max_blocks)}.`,
                  {
                    max_blocks: input.max_blocks,
                    requested_blocks: count,
                    block_size: input.block_size,
                    window_length: length,
                  },
                  {
                    remediationAction:
                      "Raise max_blocks (CLI --max-blocks), shorten length or increase block_size. Unchanged limits reproduce this refusal; larger budgets increase memory and output size.",
                  },
                );
              const end = input.offset + length;
              const blocks: ByteEntropy["blocks"] = [];
              const buffer = Buffer.alloc(65536);
              const counts = new Float64Array(256);
              const hash = createHash("sha256");
              let position = 0;
              while (position < size) {
                options?.signal?.throwIfAborted();
                const selected = position >= input.offset && position < end;
                const boundary =
                  position < input.offset
                    ? input.offset
                    : selected
                      ? end
                      : size;
                const wanted = Math.min(buffer.length, boundary - position);
                let filled = 0;
                while (filled < wanted) {
                  options?.signal?.throwIfAborted();
                  const { bytesRead } = await file.read(
                    buffer,
                    filled,
                    wanted - filled,
                    position + filled,
                  );
                  options?.signal?.throwIfAborted();
                  if (bytesRead === 0)
                    throw new RegularFileChangedError(input.path);
                  filled += bytesRead;
                }
                const bytes = buffer.subarray(0, filled);
                hash.update(bytes);
                for (const byte of bytes)
                  counts[byte] = (counts[byte] ?? 0) + 1;
                if (selected)
                  for (
                    let offset = 0;
                    offset < filled;
                    offset += input.block_size
                  ) {
                    const block = bytes.subarray(
                      offset,
                      Math.min(filled, offset + input.block_size),
                    );
                    blocks.push({
                      offset: position + offset,
                      length: block.length,
                      entropy: computeBlockEntropy(block),
                    });
                  }
                position += filled;
              }
              options?.signal?.throwIfAborted();
              if ((await file.read(buffer, 0, 1, size)).bytesRead !== 0)
                throw new RegularFileChangedError(input.path);
              options?.signal?.throwIfAborted();
              const thresholds = { high: 7.2, low: 1.0 };
              return {
                artifact: {
                  path: input.path,
                  bytes: size,
                  sha256: hash.digest("hex"),
                },
                block_size: input.block_size,
                window: { offset: input.offset, length },
                file_entropy: entropyFromCounts(counts, size),
                thresholds,
                blocks,
                runs: mergeEntropyRuns(blocks, thresholds),
                limitations: [
                  "Shannon byte entropy is a derived distribution measure, not proof of encryption, compression, format or executable behavior.",
                  "Entropy is rounded to four decimal places; high/low thresholds classify the reported rounded values. Small blocks can underestimate entropy.",
                  "Hash and file_entropy cover the entire stable file; blocks and runs cover only the selected window, starting at its offset. Empty input has entropy 0 by convention.",
                  "The entire file is read even for an empty or short window. max_blocks bounds retained rows, not source-file size, elapsed time or transport capacity; cancellation can stop the scan.",
                ],
              };
            },
            { signal: options?.signal },
          );
          return complete(report);
        } catch (cause) {
          if (!(cause instanceof RegularFileCleanupFailure)) throw cause;
          const retried = await retryRegularFileCleanup(cause, this.resources);
          if (retried.cleanup === undefined) {
            if (retried.outcome.kind === "failed") throw retried.outcome.cause;
            return complete(byteEntropySchema.parse(retried.outcome.value));
          }
          const cleanup = new AnalysisOutputError(
            operation,
            "Selected file cleanup remains incomplete.",
            { cause: cause.cleanupCause, cleanup: retried.cleanup },
          );
          let primary: AnalysisError;
          if (retried.outcome.kind === "failed")
            primary = failure(retried.outcome.cause);
          else {
            const report = byteEntropySchema.safeParse(retried.outcome.value);
            const partialObservation = report.success
              ? evidence(report.data)
              : undefined;
            const context: {
              cause: unknown;
              cleanup: AnalysisCleanupObservation;
              partialObservation?: Evidence;
            } = { cause, cleanup: retried.cleanup };
            if (partialObservation !== undefined)
              context.partialObservation = partialObservation;
            primary =
              options?.signal?.aborted === true
                ? new AnalysisCancelledError(operation, context)
                : new AnalysisOutputError(
                    operation,
                    "Byte entropy completed but file cleanup is unconfirmed.",
                    context,
                  );
          }
          return err(
            analysisErrorWithCleanupFailure(primary, cleanup, operation),
          );
        }
      });
    } catch (cause) {
      return err(failure(cause));
    }
  }
}
