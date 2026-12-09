import { constants } from "node:buffer";
import { setImmediate } from "node:timers/promises";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { readStableArtifact } from "../../artifacts/readStableArtifact.js";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import {
  createAnalysisExecution,
  type ExecutionOptions,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import { KERNEL_MODULE_PROVIDER } from "../../application/InvestigationProviders.js";
import type { KernelModulePort } from "../../application/binaryDiagnostics/KernelModulePort.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import { createEvidence, type Evidence } from "../../domain/evidence.js";
import { ElfStructureError } from "../../domain/elfStructure.js";
import {
  kernelModuleSchema,
  type InspectKernelModuleInput,
} from "../../domain/native/kernelModule.js";
import { err, ok } from "../../domain/result.js";
import {
  KernelModuleParseError,
  readKernelModuleSteps,
} from "./KernelModuleParser.js";

const operation = "inspect_kernel_module";
const failure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Kernel module metadata is not readable",
});

/** Owns source acquisition and parser turns; no module loading or target-derived file lookup. */
export class KernelModuleProvider implements KernelModulePort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  async inspect(input: InspectKernelModuleInput, options?: ExecutionOptions) {
    let sourceOnly: Evidence | undefined;
    try {
      const execution = await this.resources.run(async () => {
        const source = await readStableArtifact(
          input.path,
          Math.min(constants.MAX_LENGTH, input.max_file_bytes),
          options?.signal,
          undefined,
          this.resources,
        );
        const artifact = {
          path: input.path,
          sha256: source.sha256,
          bytes: source.bytes.length,
        };
        sourceOnly = createEvidence(
          { path: artifact.path, sha256: artifact.sha256, format: "file" },
          KERNEL_MODULE_PROVIDER,
          {
            operation,
            predicateType: "rea.kernel-module-source-read",
            parameters: { ...input },
            result: {
              phase: "source-read-complete",
              artifact,
              inventory_status: "unavailable",
            },
            confidence: "observed",
            locations: [{ kind: "artifact-path", path: artifact.path }],
            limitations: [
              "Only the stable source read is complete; no kernel-module metadata inventory is established.",
            ],
          },
        );
        const decoder = readKernelModuleSteps(
          source.bytes,
          artifact,
          input,
          options?.signal,
        );
        let state = decoder.next();
        while (!state.done) {
          await setImmediate();
          state = decoder.next();
        }
        const report = kernelModuleSchema.safeParse(state.value);
        if (
          !report.success ||
          report.data.artifact.path !== input.path ||
          report.data.artifact.sha256 !== source.sha256 ||
          report.data.artifact.bytes !== source.bytes.length
        )
          throw new AnalysisOutputError(
            operation,
            "Kernel module producer changed captured identity or returned invalid metadata.",
            { cause: report.success ? undefined : report.error },
          );
        return createAnalysisExecution(report.data, KERNEL_MODULE_PROVIDER, {
          subject: {
            path: artifact.path,
            sha256: artifact.sha256,
            format: report.data.format === null ? "file" : "elf",
          },
          locations: [{ kind: "artifact-path", path: artifact.path }],
          limitations: report.data.limitations,
        });
      });
      return ok(execution);
    } catch (cause) {
      const context = {
        cause,
        ...((cause instanceof AnalysisError ||
          cause instanceof ArtifactReaderFailure) &&
        cause.cleanup !== undefined
          ? { cleanup: cause.cleanup }
          : {}),
        ...(sourceOnly === undefined ? {} : { partialObservation: sourceOnly }),
      };
      if (
        options?.signal?.aborted === true &&
        (cause === options.signal.reason ||
          (cause instanceof ArtifactReaderFailure &&
            cause.reason === "cancelled"))
      )
        return err(
          new AnalysisCancelledError(operation, {
            ...context,
            cause: options.signal.reason,
          }),
        );
      if (cause instanceof KernelModuleParseError)
        return err(
          new AnalysisResourceConstraintError(
            operation,
            "memory",
            cause.message,
            {
              limit: cause.limit,
              maximum: cause.maximum,
              required: cause.required,
            },
            {
              ...context,
              remediationAction: `Raise ${cause.limit} (CLI --${cause.limit.replaceAll("_", "-")}) or select a smaller source. Unchanged limits reproduce this refusal; larger budgets increase retained memory/output.`,
            },
          ),
        );
      if (cause instanceof ElfStructureError) {
        return err(
          cause.kind === "unsupported"
            ? new AnalysisUnsupportedTargetError(
                operation,
                input.path,
                cause.message,
                context,
              )
            : new AnalysisInputError(operation, context, [
                {
                  path: ["path"],
                  reason: "invalid_format",
                  message: cause.message,
                },
              ]),
        );
      }
      if (cause instanceof ArtifactReaderFailure && cause.reason === "limit")
        return err(
          new AnalysisResourceConstraintError(
            operation,
            "file-size",
            cause.message,
            {
              max_file_bytes: input.max_file_bytes,
              max_buffer_bytes: constants.MAX_LENGTH,
            },
            {
              ...context,
              remediationAction:
                input.max_file_bytes < constants.MAX_LENGTH
                  ? "Raise max_file_bytes (CLI --max-file-bytes) or select a smaller file. Unchanged limits reproduce this refusal."
                  : "Select a smaller file; complete source bytes exceed this Node host's Buffer representation.",
            },
          ),
        );
      const mapped =
        cause instanceof AnalysisError ? cause : failure(input.path)(cause);
      if (sourceOnly !== undefined) mapped.retainPartialObservation(sourceOnly);
      return err(mapped);
    }
  }
}
